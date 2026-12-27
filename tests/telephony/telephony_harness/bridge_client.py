"""Calls the IVR through the SIP bridge over WebSocket, the way the browser phone will.

SIPp speaks no WebSocket, so these tests use the ``websockets`` library and send the SIP
themselves. They sign call tokens with PyJWT and the same secret and claims as the site's
``POST /api/voice/token`` (``apps/web/lib/voice/token.ts``). They need no media: the calls
check what the bridge lets through, not the audio, which the browser tests cover (M2e).
"""

from __future__ import annotations

import logging
import os
import re
import socket
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlsplit

import jwt
from websockets.exceptions import InvalidStatus
from websockets.sync.client import ClientConnection, connect

from telephony_harness.config import VOICE

_log = logging.getLogger(__name__)

BRIDGE_URL = os.environ.get(
    "BRIDGE_URL", f"ws://sip-bridge:{VOICE['bridge']['port']}{VOICE['bridge']['path']}"
)
"""The bridge's WebSocket for browsers: its place on the compose network, unless set."""
TOKEN_SECRET = os.environ.get("VOICE_TOKEN_SECRET", "voice-token-secret-for-tests-only-0000")
"""The secret shared by the site and the bridge; ``compose.test.yaml`` passes the same value."""


def call_token(
    secret: str = TOKEN_SECRET,
    issued: float | None = None,
    lifetime: int = VOICE["token"]["lifetimeSeconds"],
    **claims: str,
) -> str:
    """Signs a call token as the site does; ``claims`` override the standard ones."""
    now = int(time.time() if issued is None else issued)
    payload: dict[str, str | int] = {
        "iss": VOICE["token"]["issuer"],
        "aud": VOICE["token"]["audience"],
        "iat": now,
        "exp": now + lifetime,
        "jti": uuid.uuid4().hex,
        **claims,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


class LoggedConnection(ClientConnection):
    """A WebSocket that logs every SIP message, for the site's ``/tests`` page."""

    def send(self, message: Any, *, text: bool | None = None) -> None:
        """Logs and sends ``message``."""
        if isinstance(message, str):
            _log.info("WebSocket message sent:\n%s", message.strip())
        super().send(message, text=text)

    def recv(self, timeout: float | None = None, decode: bool | None = None) -> Any:
        """Returns the next message, logged unless it is a keep-alive."""
        message = super().recv(timeout, decode)
        text = message if isinstance(message, str) else message.decode(errors="replace")
        if text.strip():
            _log.info("WebSocket message received:\n%s", text.strip())
        return message


@contextmanager
def bridge(token: str | None, *, copies: bool = False) -> Iterator[ClientConnection]:
    """Opens the bridge's WebSocket with ``token``, as JsSIP does, with the ``sip`` subprotocol.

    With ``copies``, asks for the bridge's copy of its own leg too (ADR 0042), as the phone does.
    Raises ``websockets.exceptions.InvalidStatus`` when the bridge refuses the connection.
    """
    url = BRIDGE_URL if token is None else f"{BRIDGE_URL}?token={token}"
    if copies and token is not None:
        url += "&copy=1"
    # The bridge is on the compose network, so never go through a proxy from the environment.
    with connect(
        url,
        subprotocols=["sip"],  # type: ignore[list-item]
        open_timeout=10,
        proxy=None,
        create_connection=LoggedConnection,
    ) as socket:
        yield socket


def refusal(token: str | None) -> int | None:
    """Opens the bridge with ``token``; returns the HTTP status it refused with, or None."""
    try:
        with bridge(token):
            return None
    except InvalidStatus as refused:
        return refused.response.status_code


def read_until_closed(socket: ClientConnection, wait: float = 15) -> None:
    """Reads and drops messages until the bridge closes ``socket``, which raises.

    ``ConnectionClosed`` when it does, or ``TimeoutError`` after ``wait`` seconds.
    """
    deadline = time.monotonic() + wait
    while True:
        socket.recv(timeout=max(0.0, deadline - time.monotonic()))


def raw_handshake(
    token: str, key: str = "dGhlIHNhbXBsZSBub25jZQ==", path: str | None = None, padding: int = 0
) -> str:
    """Sends a WebSocket handshake by hand, with ``key`` as its ``Sec-WebSocket-Key``.

    ``path`` replaces the bridge's own, and ``padding`` makes the head that many bytes, with a
    header of its own.

    Returns the status line the bridge answers with, such as ``HTTP/1.1 400 Bad Request``,
    once it closes the connection. Lets a test send a handshake no client library would.
    """
    url = urlsplit(BRIDGE_URL)
    head = (
        f"GET {path or url.path}?token={token} HTTP/1.1\r\nHost: {url.hostname}\r\n"
        "Upgrade: websocket\r\nConnection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
        "Sec-WebSocket-Protocol: sip\r\n"
    )
    if padding:
        head += "X-Padding: "
        head += "x" * (padding - len(head) - len("\r\n\r\n")) + "\r\n"
    head += "\r\n"
    with socket.create_connection((url.hostname or "", url.port or 80), timeout=10) as raw:
        raw.sendall(head.encode())
        answer = b""
        while chunk := raw.recv(4096):
            answer += chunk
    return answer.decode(errors="replace").split("\r\n", 1)[0]


def invite(test_id: str, extension: str = "ivr", call_id: str | None = None) -> str:
    """Builds an INVITE with no SDP, so Asterisk makes the offer in its 200 OK."""
    return request("INVITE", test_id, extension, call_id or f"{test_id}@bridge-test")


def request(
    method: str,
    test_id: str,
    extension: str,
    call_id: str,
    cseq: int = 1,
    to_tag: str = "",
    sdp: str = "",
) -> str:
    """Builds one SIP request the way JsSIP sends them over WebSocket (RFC 7118).

    ``sdp`` is an optional body, such as the answer an ACK carries (`sdp_answer`).
    """
    to = f"<sip:{extension}@ivr.invalid>" + (f";tag={to_tag}" if to_tag else "")
    lines = [
        f"{method} sip:{extension}@ivr.invalid SIP/2.0",
        f"Via: SIP/2.0/WS browser.invalid;branch=z9hG4bK{uuid.uuid4().hex}",
        "Max-Forwards: 70",
        f"To: {to}",
        f"From: <sip:browser@ivr.invalid>;tag={test_id}",
        f"Call-ID: {call_id}",
        f"CSeq: {cseq} {method}",
        f"Contact: <sip:browser@{test_id}.invalid;transport=ws>",
        f"X-Test-Id: {test_id}",
        *(["Content-Type: application/sdp"] if sdp else []),
        f"Content-Length: {len(sdp.encode())}",
    ]
    return "\r\n".join(lines) + "\r\n\r\n" + sdp


def new_register() -> str:
    """Builds a REGISTER of its own, which the bridge answers itself, with a 405."""
    test_id = uuid.uuid4().hex
    return request("REGISTER", test_id, "browser", f"{test_id}@bridge-test")


def sdp_answer(offer: str) -> str:
    """Builds a WebRTC SDP answer to Asterisk's ``offer``, for the ACK, as a browser sends one.

    The tests place calls with no SDP in the INVITE, so Asterisk makes the offer in its 200 OK
    and, as RFC 3261 says, hangs up at once if the ACK carries no answer. This answer takes
    G.711 with made-up ICE and DTLS values and a TEST-NET-1 address (RFC 5737), so no media
    flows: the calls only check SIP, and the IVR keeps the call up until its RTP timeout.
    """
    mid = re.search(r"^a=mid:(\S+)", offer, re.MULTILINE)
    lines = [
        "v=0",
        "o=- 1 1 IN IP4 192.0.2.1",
        "s=-",
        "c=IN IP4 192.0.2.1",
        "t=0 0",
        *([f"a=group:BUNDLE {mid[1]}"] if mid else []),
        "m=audio 9 UDP/TLS/RTP/SAVPF 0",
        *([f"a=mid:{mid[1]}"] if mid else []),
        "a=rtpmap:0 PCMU/8000",
        "a=setup:active",
        "a=fingerprint:sha-256 " + ":".join(f"{byte:02X}" for byte in uuid.uuid4().bytes * 2),
        f"a=ice-ufrag:{uuid.uuid4().hex[:8]}",
        f"a=ice-pwd:{uuid.uuid4().hex}",
        "a=rtcp-mux",
        "a=sendrecv",
    ]
    return "\r\n".join(lines) + "\r\n"


def body(message: str) -> str:
    """Returns the body of SIP ``message``: what follows the blank line after the headers."""
    return message.split("\r\n\r\n", 1)[1] if "\r\n\r\n" in message else ""


def next_sip(socket: ClientConnection, wait: float) -> str | None:
    """Returns the next SIP message within ``wait`` seconds, or None.

    Keep-alives (bare CRLFs, RFC 5626), which Asterisk sends on a timer, are skipped.
    """
    deadline = time.monotonic() + wait
    while (left := deadline - time.monotonic()) > 0:
        try:
            message = socket.recv(timeout=left)
        except TimeoutError:
            return None
        text = message if isinstance(message, str) else message.decode()
        if text.strip("\r\n"):
            return text
    return None


def final_response(socket: ClientConnection, wait: float = 15) -> str:
    """Reads SIP from ``socket`` until a final (non-1xx) response and returns it."""
    deadline = time.monotonic() + wait
    while True:
        message = socket.recv(timeout=max(0.1, deadline - time.monotonic()))
        text = message if isinstance(message, str) else message.decode()
        if text.startswith("SIP/2.0 ") and not text.startswith("SIP/2.0 1"):
            return text


def header(message: str, name: str) -> str | None:
    """Returns the first value of header ``name`` in ``message``, or None."""
    for line in message.split("\r\n")[1:]:
        if not line:
            break
        key, _, value = line.partition(":")
        if key.strip().lower() == name.lower():
            return value.strip()
    return None


def answer_to(message: str, status: str, sdp: str = "", to_tag: str = "visitor") -> str:
    """Builds the browser's answer to a request from Asterisk, such as its BYE or callback INVITE.

    It carries the request's Via, From, Call-ID and CSeq, its To with ``to_tag``, and for a 2xx
    to an INVITE a Contact and ``sdp`` (`sdp_answer`), as JsSIP sends them.
    """
    to = header(message, "To") or ""
    lines = [
        f"SIP/2.0 {status}",
        *(f"Via: {via}" for via in headers(message, "Via")),
        f"From: {header(message, 'From')}",
        f"To: {to if ';tag=' in to else f'{to};tag={to_tag}'}",
        f"Call-ID: {header(message, 'Call-ID')}",
        f"CSeq: {header(message, 'CSeq')}",
        *([f"Contact: <sip:visitor@{to_tag}.invalid;transport=ws>"] if sdp else []),
        *(["Content-Type: application/sdp"] if sdp else []),
        f"Content-Length: {len(sdp.encode())}",
    ]
    return "\r\n".join(lines) + "\r\n\r\n" + sdp


def headers(message: str, name: str) -> list[str]:
    """Returns every value of header ``name`` in ``message``, in order."""
    values = []
    for line in message.split("\r\n")[1:]:
        if not line:
            break
        key, _, value = line.partition(":")
        if key.strip().lower() == name.lower():
            values.append(value.strip())
    return values


def next_request(socket: ClientConnection, method: str, wait: float) -> str:
    """Reads SIP from ``socket`` until a ``method`` request, within ``wait`` seconds."""
    deadline = time.monotonic() + wait
    while (left := deadline - time.monotonic()) > 0:
        message = next_sip(socket, left)
        if message is not None and message.startswith(f"{method} "):
            return message
    raise TimeoutError(f"no {method} within {wait} s")
