"""Calls the IVR through the SIP bridge, as the browser phone will, and checks what it refuses.

The bridge (``apps/sip-bridge``) is the only way into Asterisk's browser endpoint. These tests
open its WebSocket with call tokens they sign themselves, then send SIP over it.
"""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable, Iterator
from contextlib import ExitStack

import pytest
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import ClientConnection

from telephony_harness.bridge_client import (
    body,
    bridge,
    call_token,
    final_response,
    header,
    invite,
    next_sip,
    raw_handshake,
    read_until_closed,
    refusal,
    request,
    sdp_answer,
)
from telephony_harness.config import TESTS, VOICE
from telephony_harness.ivr_stack import (
    file_recording,
    ivr_events,
    new_test_id,
    rotate_recordings,
    wait_until_idle,
)

pytestmark = pytest.mark.sip

MAX_CALLS = VOICE["bridge"]["maxCalls"]
"""How many calls the bridge takes at once."""


@pytest.fixture
def test_id(request: pytest.FixtureRequest) -> Iterator[str]:
    """A fresh id for this test's call, once the IVR has no other call up.

    A call that reaches the IVR is recorded like the SIPp calls, so older recordings of the
    test are deleted afterwards.
    """
    wait_until_idle()
    test_id = new_test_id()
    yield test_id
    file_recording(request.node.name, test_id)
    rotate_recordings(request.node.name)


def finish_call(socket: ClientConnection, test_id: str, call_id: str, answer: str) -> None:
    """Acknowledges the IVR's ``answer`` and hangs up, so the call can't outlast its test."""
    to_tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
    assert to_tag, answer
    tag = to_tag[1]
    socket.send(request("ACK", test_id, "ivr", call_id, to_tag=tag, sdp=sdp_answer(body(answer))))
    assert ivr_events(test_id, until="answer")[0]["event"] == "answer"
    socket.send(request("BYE", test_id, "ivr", call_id, cseq=2, to_tag=tag))
    assert final_response(socket).startswith("SIP/2.0 200 ")


def test_a_call_through_the_bridge_reaches_the_ivr(test_id: str) -> None:
    call_id = f"{test_id}@bridge-test"
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        assert answer.startswith("SIP/2.0 200 "), answer
        assert header(answer, "Server") == "portfolio-ivr"
        finish_call(socket, test_id, call_id, answer)
    assert [event["event"] for event in ivr_events(test_id)][-1] == "hangup"


def test_the_bridge_refuses_a_call_to_any_other_extension(test_id: str) -> None:
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, extension="100"))
        refused = final_response(socket)
    assert refused.startswith("SIP/2.0 403 "), refused
    assert header(refused, "Server") == "portfolio-sip-bridge"
    assert ivr_events(test_id, until="answer", wait=2) == []


def test_the_bridge_copies_its_own_leg_when_asked(test_id: str) -> None:
    """ADR 0042: what it sent to Asterisk, and the status of what it refused, as JSON."""
    with bridge(call_token(), copies=True) as socket:
        socket.send(invite(test_id, extension="100"))
        assert json.loads(socket.recv(timeout=5)) == {"copy": "refused", "status": 403}
        assert final_response(socket).startswith("SIP/2.0 403 ")
    with bridge(call_token(), copies=True) as socket:
        call_id = f"{test_id}@bridge-copy"
        socket.send(invite(test_id, call_id=call_id))
        copy = json.loads(socket.recv(timeout=5))
        assert copy["copy"] == "forwarded"
        assert copy["text"].startswith("INVITE sip:ivr@")
        assert f"X-Test-Id: {test_id}" in copy["text"]
        finish_call(socket, test_id, call_id, final_response(socket))


def test_the_bridge_refuses_a_register(test_id: str) -> None:
    with bridge(call_token()) as socket:
        socket.send(request("REGISTER", test_id, "browser", f"{test_id}@bridge-test"))
        assert final_response(socket).startswith("SIP/2.0 405 ")


@pytest.mark.parametrize(
    ("name", "sign"),
    [
        ("none", lambda: None),
        ("unsigned", lambda: "not-a-token"),
        ("wrong secret", lambda: call_token(secret="another-secret-that-is-long-enough-0000")),
        ("wrong audience", lambda: call_token(aud="asterisk")),
        ("wrong issuer", lambda: call_token(iss="someone-else")),
    ],
)
def test_the_bridge_refuses_a_bad_token(name: str, sign: Callable[[], str | None]) -> None:
    # Signed now, not when pytest collects the tests, or it could be refused for its age.
    assert refusal(sign()) == 401, name


def test_the_bridge_refuses_an_expired_token() -> None:
    assert refusal(call_token(issued=time.time() - 90, lifetime=60)) == 401


def test_the_bridge_admits_each_token_once() -> None:
    token = call_token()
    with bridge(token):
        pass
    assert refusal(token) == 401


def test_the_bridge_turns_away_calls_past_its_limit() -> None:
    with ExitStack() as calls:
        for _ in range(MAX_CALLS):
            calls.enter_context(bridge(call_token()))
        assert refusal(call_token()) == 503


def test_the_bridge_refuses_a_frame_that_hides_a_second_message(test_id: str) -> None:
    call_id = f"{test_id}@bridge-test"
    smuggled = request("OPTIONS", test_id, "ivr", f"{test_id}-smuggled@bridge-test")
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id) + smuggled)
        refused = final_response(socket)
        assert refused.startswith("SIP/2.0 400 "), refused
        assert header(refused, "Server") == "portfolio-sip-bridge"
        # Asterisk never answers either message: no SIP comes back.
        late = next_sip(socket, wait=2)
        assert late is None, late
    assert ivr_events(test_id, until="answer", wait=2) == []


def test_the_bridge_answers_a_bad_escape_and_keeps_running(test_id: str) -> None:
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, extension="%E0%A4%A"))
        assert final_response(socket).startswith("SIP/2.0 400 ")
    with bridge(call_token()):
        pass


def test_the_bridge_holds_each_visitor_to_one_call() -> None:
    with bridge(call_token(sub="visitor-a")):
        assert refusal(call_token(sub="visitor-a")) == 429
        with bridge(call_token(sub="visitor-b")):
            pass


def test_the_bridge_refuses_a_second_call_disguised_as_the_first(test_id: str) -> None:
    call_id = f"{test_id}@bridge-test"
    second_id = new_test_id()
    # The first call's Call-ID and CSeq number, but its own test id, and so its own From tag.
    to_ivr = invite(second_id, call_id=call_id)
    to_other = invite(second_id, extension="100", call_id=call_id)
    # Numbered like a re-INVITE, with a tag inside the To header's URI, where it is no To tag.
    to_header = "To: <sip:100@ivr.invalid"
    tag_in_uri = request("INVITE", second_id, "100", call_id, cseq=2).replace(
        to_header, f"{to_header};tag=made-up"
    )
    assert f"{to_header};tag=made-up>" in tag_in_uri
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        to_tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
        assert answer.startswith("SIP/2.0 200 "), answer
        assert to_tag, answer
        ack = request(
            "ACK", test_id, "ivr", call_id, to_tag=to_tag[1], sdp=sdp_answer(body(answer))
        )
        # An ACK is never answered, so the bridge drops this one silently.
        socket.send(ack + to_other)
        socket.send(ack)
        ivr_events(test_id, until="answer")

        for disguised in (to_ivr, to_other, tag_in_uri):
            socket.send(disguised)
            refused = final_response(socket)
            assert refused.startswith("SIP/2.0 400 "), refused
            assert header(refused, "Server") == "portfolio-sip-bridge"

        # The first call is still up, and ends as usual.
        socket.send(request("BYE", test_id, "ivr", call_id, cseq=3, to_tag=to_tag[1]))
        assert final_response(socket).startswith("SIP/2.0 200 ")
    events = [event["event"] for event in ivr_events(test_id)]
    assert events.count("answer") == 1, events
    assert ivr_events(second_id, until="answer", wait=2) == []


def test_the_bridge_refuses_a_new_call_after_bye(test_id: str) -> None:
    call_id = f"{test_id}@bridge-test"
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        to_tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
        assert answer.startswith("SIP/2.0 200 "), answer
        assert to_tag, answer
        socket.send(
            request("ACK", test_id, "ivr", call_id, to_tag=to_tag[1], sdp=sdp_answer(body(answer)))
        )
        ivr_events(test_id, until="answer")
        socket.send(request("BYE", test_id, "ivr", call_id, cseq=2, to_tag=to_tag[1]))
        assert final_response(socket).startswith("SIP/2.0 200 ")

        ended = time.monotonic()

        # The same Call-ID again: the bridge answers itself, and Asterisk never sees it.
        socket.send(invite(test_id, call_id=call_id))
        refused = final_response(socket)
        assert refused.startswith("SIP/2.0 403 "), refused
        assert header(refused, "Server") == "portfolio-sip-bridge"
        # A connection carries one call, so the bridge closes it soon after.
        with pytest.raises(ConnectionClosed) as closed:
            read_until_closed(socket)
        assert closed.value.rcvd is not None
        assert closed.value.rcvd.reason == "call ended"
        grace = VOICE["bridge"]["callEndGraceSeconds"]
        assert grace - 1 <= time.monotonic() - ended <= grace + TESTS.getfloat("limits", "slack")
    events = [event["event"] for event in ivr_events(test_id)]
    assert events.count("answer") == 1, events


def test_the_bridge_keeps_its_call_slots_after_bad_handshakes() -> None:
    for _ in range(MAX_CALLS + 2):
        assert raw_handshake(call_token(), key="bad") == "HTTP/1.1 400 Bad Request"
    with ExitStack() as calls:
        for _ in range(MAX_CALLS):
            calls.enter_context(bridge(call_token()))


def test_the_bridge_refuses_a_header_it_does_not_know(test_id: str) -> None:
    routed = invite(test_id).replace(
        "Max-Forwards: 70", "Max-Forwards: 70\r\nRoute: <sip:elsewhere.invalid;lr>"
    )
    with bridge(call_token()) as socket:
        socket.send(routed)
        refused = final_response(socket)
    assert refused.startswith("SIP/2.0 400 "), refused
    assert header(refused, "Server") == "portfolio-sip-bridge"
    assert ivr_events(test_id, until="answer", wait=2) == []
