"""Calls the sample IVR with SIPp and checks, from Asterisk's log, which branch ran.

The menu contract is in .claude/skills/asterisk-dialplan/SKILL.md.
"""

from __future__ import annotations

import itertools
from collections.abc import Callable

import pytest

from sip_harness.ivr_stack import (
    ivr_events,
    new_test_id,
    rotate_recordings,
    run_sipp,
    sipp_run,
    wait_until_idle,
)

pytestmark = pytest.mark.sip

_ports = itertools.count(5100)

Call = Callable[..., tuple[int, list[dict[str, str]], str]]


@pytest.fixture
def call(request: pytest.FixtureRequest) -> Call:
    """Places one call for the running test; returns SIPp's exit code, events and output.

    The call's id starts with the test's name, so its recording does too, and only the newest
    recordings of each test are kept (``IVR_RECORDINGS_KEEP``).
    """

    def place(scenario: str, password: str | None = None) -> tuple[int, list[dict[str, str]], str]:
        wait_until_idle()
        test_id = new_test_id(request.node.name)
        extra = {"password": password} if password else {}
        result = run_sipp(sipp_run(scenario, test_id, next(_ports), **extra))
        until = "answer" if password else "hangup"
        events = ivr_events(test_id, until=until)
        rotate_recordings(request.node.name)
        return result.returncode, events, result.stdout + result.stderr

    return place


def names(events: list[dict[str, str]]) -> list[str]:
    """Returns the events' names, in order."""
    return [event["event"] for event in events]


def test_pressing_1_plays_the_sample_prompt(call: Call) -> None:
    code, events, output = call("ivr_sample.xml")
    assert code == 0, output
    assert {"event": "branch", "name": "sample"}.items() <= events[2].items()
    assert names(events) == ["answer", "choice", "branch", "hangup"]


def test_pressing_2_reads_back_the_digits(call: Call) -> None:
    code, events, output = call("ivr_keypad.xml")
    assert code == 0, output
    digits = [event for event in events if event["event"] == "digits"]
    assert [event["digits"] for event in digits] == ["42"]
    assert "keypad" in [event.get("name") for event in events]


def test_pressing_3_runs_the_echo_test_until_pound(call: Call) -> None:
    code, events, output = call("ivr_echo.xml")
    assert code == 0, output
    assert "echo" in [event.get("name") for event in events]
    assert names(events)[-1] == "hangup"


def test_an_invalid_digit_re_prompts(call: Call) -> None:
    code, events, output = call("ivr_invalid.xml")
    assert code == 0, output
    assert names(events) == ["answer", "choice", "invalid", "hangup"]


def test_no_input_hangs_up(call: Call) -> None:
    code, events, output = call("ivr_no_input.xml")
    assert code == 0, output
    assert names(events) == ["answer", "noinput", "hangup"]
    # 16 is a normal clearing: the IVR hung up on purpose.
    assert events[-1]["cause"] == "16"


def test_a_wrong_password_is_refused(call: Call) -> None:
    code, events, output = call("bad_auth.xml", password="not-the-password")
    assert code == 0, output
    assert events == []
