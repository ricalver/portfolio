"""The call return app (ADR 0044), called through the bridge as the browser phone calls it.

The test calls the app's extension, hears it hang up, and waits on the same WebSocket for
Asterisk's one callback, which the bridge lets through to that connection only.
"""

from __future__ import annotations

import re
import time

import pytest
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import ClientConnection

from telephony_harness.bridge_client import (
    answer_to,
    body,
    bridge,
    call_token,
    final_response,
    header,
    invite,
    next_request,
    read_until_closed,
    request,
    sdp_answer,
)
from telephony_harness.config import DIALPLAN, VOICE
from telephony_harness.ivr_stack import ivr_events, new_test_id, wait_until_idle

pytestmark = pytest.mark.sip

CALLBACK = VOICE["callback"]
EXTENSION = CALLBACK["extension"]
DELAY = CALLBACK["minDelaySeconds"]
"""The shortest delay the bridge allows, so the tests wait as little as they can."""
RING = DIALPLAN.getint("CALLBACK_RING")
"""How long the callback rings."""


def hangups(test_id: str, want: int = 2, wait: float = 10) -> int:
    """Counts the app's hangup notices for ``test_id``, waiting up to ``wait`` s for ``want``."""
    deadline = time.monotonic() + wait
    while True:
        events = ivr_events(test_id, until="hangup", app="call-return", wait=0)
        count = sum(event["event"] == "hangup" for event in events)
        if count >= want or time.monotonic() > deadline:
            return count
        time.sleep(0.5)


def closed_for(socket: ClientConnection) -> str:
    """Waits until the bridge closes ``socket`` and returns its reason."""
    with pytest.raises(ConnectionClosed) as closed:
        read_until_closed(socket, wait=RING + 15)
    assert closed.value.rcvd is not None
    return closed.value.rcvd.reason


@pytest.fixture
def test_id() -> str:
    """A fresh id for this test's calls, once the IVR has no other call up."""
    wait_until_idle()
    return new_test_id()


def call_the_app(socket: ClientConnection, test_id: str, delay: int) -> None:
    """Calls the app asking for a callback after ``delay`` seconds, until the app hangs up."""
    call_id = f"{test_id}@callback-test"
    socket.send(
        invite(test_id, extension=EXTENSION, call_id=call_id).replace(
            "Content-Length:", f"X-Callback-Delay: {delay}\r\nContent-Length:"
        )
    )
    answer = final_response(socket)
    assert answer.startswith("SIP/2.0 200 "), answer
    tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
    assert tag, answer
    ack = request("ACK", test_id, EXTENSION, call_id, to_tag=tag[1], sdp=sdp_answer(body(answer)))
    socket.send(ack)
    bye = next_request(socket, "BYE", wait=30)
    socket.send(answer_to(bye, "200 OK"))


# RFC 3261 25.1: a host name's last label starts with a letter. JsSIP drops a request whose
# From host breaks that, such as a container ID like 32a23ac1cf8d.
FROM_HOST = re.compile(r"<sip:[^@>]+@((?:[A-Za-z0-9-]+\.)*[A-Za-z][A-Za-z0-9-]*)[:;>]")


def assert_parseable_from(request: str) -> None:
    """Checks that the request's From names a host a browser's SIP stack can parse."""
    value = header(request, "From") or ""
    assert FROM_HOST.search(value), value


def test_the_app_calls_the_browser_back_on_the_same_connection(test_id: str) -> None:
    with bridge(call_token()) as socket:
        call_the_app(socket, test_id, DELAY)
        callback = next_request(socket, "INVITE", wait=DELAY + 15)
        assert header(callback, "X-Callback-Id")
        assert "Call return" in (header(callback, "From") or "")
        assert_parseable_from(callback)
        socket.send(answer_to(callback, "180 Ringing"))
        socket.send(answer_to(callback, "200 OK", sdp=sdp_answer(body(callback))))
        next_request(socket, "ACK", wait=10)
        # The app says hello again and hangs up.
        bye = next_request(socket, "BYE", wait=30)
        socket.send(answer_to(bye, "200 OK"))
        assert closed_for(socket) == "call ended"
    events = ivr_events(test_id, until="callback-answer", app="call-return")
    steps = [event["event"] for event in events if event["event"] != "hangup"]
    assert steps == ["answer", "callback-due", "callback-ring", "callback-answer"]
    # The app's call and the callback each end with a hangup notice of their own.
    assert hangups(test_id) == 2


def test_a_declined_callback_ends_there(test_id: str) -> None:
    with bridge(call_token()) as socket:
        call_the_app(socket, test_id, DELAY)
        callback = next_request(socket, "INVITE", wait=DELAY + 15)
        socket.send(answer_to(callback, "486 Busy Here"))
        next_request(socket, "ACK", wait=10)
        assert closed_for(socket) == "call ended"
    events = ivr_events(test_id, until="callback-ended", app="call-return")
    assert events[-1] == {**events[-1], "event": "callback-ended", "status": "BUSY"}


def test_a_call_to_the_ivr_gets_no_callback(test_id: str) -> None:
    """Only the app's call asks for one: the IVR's connection closes after its call."""
    call_id = f"{test_id}@no-callback"
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
        assert tag, answer
        socket.send(
            request("ACK", test_id, "ivr", call_id, to_tag=tag[1], sdp=sdp_answer(body(answer)))
        )
        socket.send(request("BYE", test_id, "ivr", call_id, cseq=2, to_tag=tag[1]))
        assert final_response(socket).startswith("SIP/2.0 200 ")
        assert closed_for(socket) == "call ended"
    assert ivr_events(test_id, until="callback-due", app="call-return", wait=1) == []
