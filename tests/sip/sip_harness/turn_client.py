"""Talks to the coturn relay the way a browser does, to check what it allows (ADR 0031).

The tests make TURN credentials as the site's ``POST /api/voice/token`` does
(``apps/web/lib/voice/turn.ts``, the TURN REST API scheme): the user name is
``<expiry>:<visitor>`` and the password is the Base64 HMAC-SHA1 of that name with the secret
shared with coturn. Messages are built and read with aioice's STUN codec; this module only
sends them, over UDP or TCP, and answers the relay's 401 challenge.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import socket
import time
import uuid
from dataclasses import dataclass
from types import TracebackType
from typing import Literal, Self

from aioice import stun
from aioice.turn import make_integrity_key

TURN_HOST = os.environ.get("TURN_HOST", "coturn")
"""The relay's compose service name; ``compose.test.yaml`` sets it."""
TURN_PORT = 3478
"""The relay's port, for UDP and TCP."""
TURN_SECRET = os.environ.get("VOICE_TURN_SECRET", "voice-turn-secret-for-tests-only-00000")
"""The secret shared by the site and coturn; ``compose.test.yaml`` passes the same value."""
UDP = 17
"""REQUESTED-TRANSPORT for a UDP relay, the only kind coturn opens here."""
TCP = 6
"""REQUESTED-TRANSPORT for a TCP relay, which coturn refuses (``no-tcp-relay``)."""


@dataclass(frozen=True)
class Credentials:
    """A TURN user name and password."""

    username: str
    password: str


def turn_credentials(
    secret: str = TURN_SECRET,
    lifetime: int = 300,
    visitor: str | None = None,
    now: float | None = None,
) -> Credentials:
    """Makes credentials as the site does, valid for ``lifetime`` seconds from ``now``.

    ``visitor`` defaults to a new UUID, so each test has its own user and quota.
    """
    expiry = int(time.time() if now is None else now) + lifetime
    username = f"{expiry}:{visitor or uuid.uuid4().hex}"
    digest = hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()
    return Credentials(username, base64.b64encode(digest).decode())


def error_code(reply: stun.Message) -> int | None:
    """Returns the reply's STUN error code, such as 401 or 403, or None for a success."""
    if reply.message_class != stun.Class.ERROR:
        return None
    code, _reason = reply.attributes["ERROR-CODE"]
    return int(code)


class TurnClient:
    """One TURN session from this container to the relay, over UDP or TCP.

    Use it as a context manager: on exit it deletes its allocation, if it has one, so a test
    never holds a relay port or quota after it ends.
    """

    def __init__(
        self,
        credentials: Credentials | None = None,
        transport: Literal["udp", "tcp"] = "udp",
        host: str = TURN_HOST,
        port: int = TURN_PORT,
        timeout: float = 2.0,
    ) -> None:
        """Prepares a session; nothing is sent until the first request."""
        self.credentials = credentials
        self.transport = transport
        self.address = (socket.gethostbyname(host), port)
        self.timeout = timeout
        self.realm: str | None = None
        self.nonce: bytes | None = None
        self.allocated = False
        kind = socket.SOCK_DGRAM if transport == "udp" else socket.SOCK_STREAM
        self.socket = socket.socket(socket.AF_INET, kind)
        self.socket.settimeout(timeout)
        if transport == "tcp":
            self.socket.connect(self.address)

    def __enter__(self) -> Self:
        """Returns the session."""
        return self

    def __exit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        trace: TracebackType | None,
    ) -> None:
        """Deletes the allocation, if any, and closes the socket."""
        try:
            if self.allocated:
                self.request(stun.Method.REFRESH, {"LIFETIME": 0})
        finally:
            self.socket.close()

    def _exchange(self, message: stun.Message) -> stun.Message:
        """Sends ``message`` and returns the reply with its transaction id.

        UDP requests are sent up to three times, since a datagram may be lost.
        """
        data = bytes(message)
        if self.transport == "tcp":
            self.socket.sendall(data)
            return stun.parse_message(self._read_tcp())
        for _attempt in range(3):
            self.socket.sendto(data, self.address)
            try:
                while True:
                    reply = stun.parse_message(self.socket.recv(2048))
                    if reply.transaction_id == message.transaction_id:
                        return reply
            except TimeoutError:
                continue
        raise TimeoutError(f"no reply from the relay at {self.address}")

    def _read_tcp(self) -> bytes:
        """Reads one STUN message from the TCP stream: a 20-byte header, then its body."""
        header = self._read_exactly(stun.HEADER_LENGTH)
        length = int.from_bytes(header[2:4], "big")
        return header + self._read_exactly(length)

    def _read_exactly(self, size: int) -> bytes:
        data = b""
        while len(data) < size:
            chunk = self.socket.recv(size - len(data))
            if not chunk:
                raise ConnectionError("the relay closed the connection")
            data += chunk
        return data

    def _send(self, method: stun.Method, attributes: dict[str, object]) -> stun.Message:
        """Sends one request, signed once the relay has said its realm and nonce."""
        message = stun.Message(method, stun.Class.REQUEST, attributes=dict(attributes))
        if self.credentials is not None and self.realm is not None:
            message.attributes["USERNAME"] = self.credentials.username
            message.attributes["REALM"] = self.realm
            message.attributes["NONCE"] = self.nonce
            key = make_integrity_key(
                self.credentials.username, self.realm, self.credentials.password
            )
            message.add_message_integrity(key)
        message.add_fingerprint()
        return self._exchange(message)

    def request(self, method: stun.Method, attributes: dict[str, object]) -> stun.Message:
        """Sends a request and returns the relay's final reply.

        A 401 that brings a realm and nonce, or a 438 stale nonce, is answered once with the
        credentials, as a browser does. Without credentials the 401 is the reply.
        """
        reply = self._send(method, attributes)
        if error_code(reply) in (401, 438) and self.credentials is not None:
            first_challenge = self.realm is None
            self.realm = reply.attributes.get("REALM", self.realm)
            self.nonce = reply.attributes.get("NONCE", self.nonce)
            if first_challenge or error_code(reply) == 438:
                reply = self._send(method, attributes)
        return reply

    def binding(self) -> stun.Message:
        """Sends a STUN Binding request, which asks the relay for this client's address."""
        return self.request(stun.Method.BINDING, {})

    def allocate(self, requested_transport: int = UDP) -> stun.Message:
        """Asks for a relay; on success the reply's XOR-RELAYED-ADDRESS is where it listens."""
        reply = self.request(stun.Method.ALLOCATE, {"REQUESTED-TRANSPORT": requested_transport})
        self.allocated = error_code(reply) is None
        return reply

    def create_permission(self, peer_ip: str) -> stun.Message:
        """Asks the relay to let ``peer_ip`` exchange packets with this allocation."""
        return self.request(stun.Method.CREATE_PERMISSION, {"XOR-PEER-ADDRESS": (peer_ip, 0)})
