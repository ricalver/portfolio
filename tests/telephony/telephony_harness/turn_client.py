"""Talks to the coturn relay with aioice's TURN client, the way a browser does (ADR 0031).

The tests make TURN credentials as the site's ``POST /api/voice/token`` does
(``apps/web/lib/voice/turn.ts``, the TURN REST API scheme): the user name is
``<expiry>:<visitor>`` and the password is the Base64 HMAC-SHA1 of that name with the secret
shared with coturn. Everything on the wire is aioice's: its ``TurnClientUdpProtocol`` and
``TurnClientTcpProtocol`` allocate, answer the 401 challenge, bind channels, relay data and
delete the allocation. This module only opens them and collects what the relay sends back.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import os
import socket
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Literal

from aioice import stun
from aioice.turn import TurnClientTcpProtocol, TurnClientUdpProtocol

from telephony_harness.config import COTURN, VOICE

TURN_HOST = os.environ.get("TURN_HOST", "turn")
"""The relay's name on the DMZ network, where it listens; ``compose.test.yaml`` sets it."""
TURN_PORT = COTURN.getint("listening-port")
"""The relay's port, for UDP and TCP."""
TURN_SECRET = os.environ.get("VOICE_TURN_SECRET", "voice-turn-secret-for-tests-only-&|-0000")
"""The secret shared by the site and coturn; ``compose.test.yaml`` passes the same value."""
LIFETIME = COTURN.getint("max-allocate-lifetime")
"""The allocation lifetime the tests ask for: coturn's ``max-allocate-lifetime``."""
TCP = 6
"""REQUESTED-TRANSPORT for a TCP relay, which coturn refuses (``no-tcp-relay``)."""

TurnProtocol = TurnClientUdpProtocol | TurnClientTcpProtocol
"""aioice's TURN client, over UDP or TCP."""


@dataclass(frozen=True)
class Credentials:
    """A TURN user name and password."""

    username: str
    password: str


def turn_credentials(
    secret: str = TURN_SECRET,
    lifetime: int = VOICE["turn"]["credentialSeconds"],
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


def turn_address(host: str = TURN_HOST, port: int = TURN_PORT) -> tuple[str, int]:
    """Returns the relay's listening address."""
    return socket.gethostbyname(host), port


class Received(asyncio.DatagramProtocol):
    """Collects what peers send back through the relay."""

    def __init__(self) -> None:
        """Starts with nothing received."""
        self.datagrams: asyncio.Queue[tuple[bytes, tuple[str, int]]] = asyncio.Queue()

    def datagram_received(self, data: bytes, addr: tuple[str, int]) -> None:
        """Keeps a datagram a peer sent through the relay."""
        self.datagrams.put_nowait((data, addr))


@asynccontextmanager
async def turn_client(
    credentials: Credentials | None = None,
    transport: Literal["udp", "tcp"] = "udp",
    server: tuple[str, int] | None = None,
) -> AsyncIterator[TurnProtocol]:
    """Opens aioice's TURN client to the relay, without allocating yet.

    Call ``connect()`` on it to allocate. On exit the allocation, if any, is deleted, so a test
    never holds a relay port or quota after it ends. Its ``receiver`` is a `Received`.
    """
    address = server or turn_address()
    username, password = (
        (credentials.username, credentials.password) if credentials else (None, None)
    )
    loop = asyncio.get_running_loop()
    client: TurnProtocol
    if transport == "tcp":
        _, client = await loop.create_connection(
            lambda: TurnClientTcpProtocol(address, username, password, LIFETIME, LIFETIME),
            *address,
        )
    else:
        _, client = await loop.create_datagram_endpoint(
            lambda: TurnClientUdpProtocol(address, username, password, LIFETIME, LIFETIME),
            remote_addr=address,
        )
    client.receiver = Received()
    try:
        yield client
    finally:
        if client.relayed_address is not None:
            await client.delete()
        else:
            client.transport.close()


def stun_request(method: stun.Method, **attributes: object) -> stun.Message:
    """Builds a STUN request for aioice's ``request`` and ``request_with_retry``.

    Attribute names are given with underscores: ``REQUESTED_TRANSPORT=6``.
    """
    message = stun.Message(method, stun.Class.REQUEST)
    message.attributes.update({name.replace("_", "-"): value for name, value in attributes.items()})
    return message
