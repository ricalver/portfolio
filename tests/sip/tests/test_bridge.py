"""Calls the IVR through the SIP bridge, as the browser phone will, and checks what it refuses.

The bridge (``apps/sip-bridge``) is the only way into Asterisk's browser endpoint. These tests
open its WebSocket with call tokens they sign themselves, then send SIP over it.
"""

from __future__ import annotations

import re
import time
from collections.abc import Iterator
from contextlib import ExitStack

import pytest
from websockets.exceptions import InvalidStatus

from sip_harness.bridge_client import (
    bridge,
    call_token,
    final_response,
    header,
    invite,
    request,
)
from sip_harness.ivr_stack import ivr_events, new_test_id, rotate_recordings, wait_until_idle

pytestmark = pytest.mark.sip

MAX_CALLS = 3
"""The bridge's ``BRIDGE_MAX_CALLS`` default."""


@pytest.fixture
def test_id(request: pytest.FixtureRequest) -> Iterator[str]:
    """A fresh id for this test's call, once the IVR has no other call up.

    A call that reaches the IVR is recorded like the SIPp calls, so older recordings of the
    test are deleted afterwards.
    """
    wait_until_idle()
    yield new_test_id(request.node.name)
    rotate_recordings(request.node.name)


def refusal(token: str | None) -> int:
    """Opens the bridge with ``token`` and returns the HTTP status it refused with."""
    with pytest.raises(InvalidStatus) as refused, bridge(token):
        pass
    return refused.value.response.status_code


def test_a_call_through_the_bridge_reaches_the_ivr(test_id: str) -> None:
    call_id = f"{test_id}@bridge-test"
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        assert answer.startswith("SIP/2.0 200 "), answer
        assert header(answer, "Server") == "portfolio-ivr"
        to_tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
        assert to_tag, answer
        tag = to_tag[1]
        socket.send(request("ACK", test_id, "ivr", call_id, to_tag=tag))
        assert ivr_events(test_id, until="answer")[0]["event"] == "answer"
        socket.send(request("BYE", test_id, "ivr", call_id, cseq=2, to_tag=tag))
        assert final_response(socket).startswith("SIP/2.0 200 ")
    assert [event["event"] for event in ivr_events(test_id)][-1] == "hangup"


def test_the_bridge_refuses_a_call_to_any_other_extension(test_id: str) -> None:
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, extension="100"))
        refused = final_response(socket)
    assert refused.startswith("SIP/2.0 403 "), refused
    assert header(refused, "Server") == "portfolio-sip-bridge"
    assert ivr_events(test_id, until="answer", wait=2) == []


def test_the_bridge_refuses_a_register(test_id: str) -> None:
    with bridge(call_token()) as socket:
        socket.send(request("REGISTER", test_id, "browser", f"{test_id}@bridge-test"))
        assert final_response(socket).startswith("SIP/2.0 405 ")


@pytest.mark.parametrize(
    ("name", "token"),
    [
        ("none", None),
        ("unsigned", "not-a-token"),
        ("wrong secret", call_token(secret="another-secret-that-is-long-enough-0000")),
        ("wrong audience", call_token(aud="asterisk")),
    ],
)
def test_the_bridge_refuses_a_bad_token(name: str, token: str | None) -> None:
    assert refusal(token) == 401, name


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
