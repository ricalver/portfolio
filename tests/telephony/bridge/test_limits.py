"""Checks that the running SIP bridge holds to its limits in ``config/voice.json``.

Each test goes up to a limit, which the bridge allows, and then past it. `bridge.test_bridge`
checks ``maxCalls``, ``extension``, the claims of a call token and ``callEndGraceSeconds``, and
the bridge's unit tests check what can't be reached from here: ``maxCallSeconds``, as the IVR
hangs up first, ``maxRemembered`` and ``asteriskConnectSeconds``.
"""

from __future__ import annotations

import socket
import time
from urllib.parse import urlsplit

import pytest
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import ClientConnection

from telephony_harness.bridge_client import (
    BRIDGE_URL,
    bridge,
    call_token,
    final_response,
    new_register,
    raw_handshake,
    read_until_closed,
    refusal,
)
from telephony_harness.config import TESTS, VOICE

pytestmark = pytest.mark.sip

BRIDGE = VOICE["bridge"]
MAX_AGE = VOICE["token"]["maxAgeSeconds"]
SLACK = TESTS.getfloat("limits", "slack")
"""Most seconds more than a limit that something may take to end."""

KEEPALIVE = "\r\n\r\n"

SIGNED_AT = time.time()
"""When `LONG_TOKEN` was signed: as pytest collects the tests, so most of its age goes by while
others run."""
LONG_TOKEN = call_token(issued=SIGNED_AT, lifetime=10 * MAX_AGE)
"""A token whose ``exp`` is far past the oldest age the bridge accepts."""


def closed_with(socket: ClientConnection, wait: float) -> tuple[int, str]:
    """Waits for the bridge to close ``socket``; returns the code and reason it gave."""
    with pytest.raises(ConnectionClosed) as closed:
        read_until_closed(socket, wait)
    assert closed.value.rcvd is not None, "the bridge dropped the connection without a close"
    return closed.value.rcvd.code, closed.value.rcvd.reason


def test_a_connection_without_a_call_is_closed_in_time() -> None:
    limit = BRIDGE["inviteWaitSeconds"]
    with bridge(call_token()) as phone:
        opened = time.monotonic()
        assert closed_with(phone, limit + SLACK) == (1008, "no call")
    assert limit - 1 <= time.monotonic() - opened <= limit + SLACK


def test_a_connection_may_send_so_many_frames_and_no_more() -> None:
    with bridge(call_token()) as phone:
        for _ in range(BRIDGE["maxFramesPerWindow"] - 1):
            phone.send(KEEPALIVE)
        # The last frame allowed is answered, so all of them were let through.
        phone.send(new_register())
        assert final_response(phone).startswith("SIP/2.0 405 ")
        phone.send(KEEPALIVE)
        assert closed_with(phone, SLACK) == (1008, "too many frames")


def test_a_connection_is_closed_at_the_last_refused_frame() -> None:
    with bridge(call_token()) as phone:
        for _ in range(BRIDGE["maxRefusedFrames"]):
            phone.send(new_register())
            assert final_response(phone).startswith("SIP/2.0 405 ")
        assert closed_with(phone, SLACK) == (1008, "too many refused frames")


def test_a_frame_may_be_so_big_and_no_bigger() -> None:
    size = BRIDGE["maxFrameBytes"]
    with bridge(call_token()) as phone:
        phone.send("x" * size)
        phone.send(new_register())
        # The big frame isn't SIP, so it may get an answer of its own first.
        while not (answer := final_response(phone)).startswith("SIP/2.0 405 "):
            assert answer.startswith("SIP/2.0 400 "), answer
        phone.send("x" * (size + 1))
        code, _ = closed_with(phone, SLACK)
        assert code == 1009


def test_a_slow_handshake_is_dropped_in_time() -> None:
    limit = BRIDGE["handshakeSeconds"]
    url = urlsplit(BRIDGE_URL)
    address = (url.hostname or "", url.port or 80)
    with socket.create_connection(address, timeout=limit + SLACK) as raw:
        opened = time.monotonic()
        raw.sendall(f"GET {url.path} HTTP/1.1\r\nHost: {url.hostname}\r\n".encode())
        answer = b""
        while chunk := raw.recv(4096):
            answer += chunk
    assert answer.startswith(b"HTTP/1.1 408 ")
    assert limit - 1 <= time.monotonic() - opened <= limit + SLACK


def test_the_head_of_a_handshake_may_be_so_big_and_no_bigger() -> None:
    size = BRIDGE["maxHandshakeHeaderBytes"]
    # A little under: Node counts the bytes in its own way. The bridge read it all, and then
    # refused the token.
    assert raw_handshake("not-a-token", padding=size - 512) == "HTTP/1.1 401 Unauthorized"
    assert raw_handshake("not-a-token", padding=size + 512).startswith("HTTP/1.1 431 ")


def test_no_other_path_is_answered() -> None:
    assert raw_handshake(call_token(), path=f"{BRIDGE['path']}2") == "HTTP/1.1 404 Not Found"


@pytest.mark.slow
def test_a_token_is_refused_once_too_old_whatever_its_expiry() -> None:
    """Last here, as run alone it has to wait for the token to age."""
    time.sleep(max(0.0, SIGNED_AT + MAX_AGE + 1 - time.time()))
    assert refusal(LONG_TOKEN) == 401
