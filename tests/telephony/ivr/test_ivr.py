"""Calls the sample IVR with SIPp and checks, from Asterisk's log, which branch ran.

The menu: 1 plays a sample prompt, 2 reads back keys, 3 is an echo test and 4 joins the DTMF echo
app. Any other choice, or three silences in a row, is covered here too.
"""

from __future__ import annotations

import itertools
from collections.abc import Callable

import pytest

from telephony_harness.config import DIALPLAN, TESTS
from telephony_harness.ivr_stack import (
    TESTER_PASSWORD,
    file_recording,
    ivr_events,
    new_test_id,
    rotate_recordings,
    run_sipp,
    sipp_run,
    wait_until_idle,
)

pytestmark = pytest.mark.sip

_ports = itertools.count(TESTS.getint("ports", "ivr_sip"))

Call = Callable[..., tuple[int, list[dict[str, str]], str]]


@pytest.fixture
def call(request: pytest.FixtureRequest) -> Call:
    """Places one call for the running test; returns SIPp's exit code, events and output.

    The call's id is a random UUID. Its recording is renamed to start with the test's name, and
    only the newest recordings of each test are kept (``IVR_RECORDINGS_KEEP``).
    """

    def place(
        scenario: str, password: str | None = None, caller: str | None = None
    ) -> tuple[int, list[dict[str, str]], str]:
        wait_until_idle()
        test_id = new_test_id()
        extra = {"password": password} if password else {}
        if caller:
            extra["caller"] = caller
        result = run_sipp(sipp_run(scenario, test_id, next(_ports), **extra))
        until = "answer" if password or caller else "hangup"
        events = ivr_events(test_id, until=until)
        file_recording(request.node.name, test_id)
        rotate_recordings(request.node.name)
        return result.returncode, events, result.stdout + result.stderr

    return place


def menus(events: list[dict[str, str]]) -> list[str]:
    """Returns, for each time the menu played, the step that led back to it."""
    return [event["from"] for event in events if event["event"] == "menu"]


def names(events: list[dict[str, str]]) -> list[str]:
    """Returns the events' names, in order."""
    return [event["event"] for event in events]


def test_pressing_1_plays_the_sample_prompt_and_returns_to_the_menu(call: Call) -> None:
    code, events, output = call("ivr_sample.xml")
    assert code == 0, output
    assert names(events) == ["answer", "menu", "choice", "branch", "menu", "hangup"]
    assert events[3]["name"] == "sample"
    assert menus(events) == ["start", "sample"]


def test_pressing_2_reads_back_the_digits_and_returns_to_the_menu(call: Call) -> None:
    code, events, output = call("ivr_keypad.xml")
    assert code == 0, output
    assert names(events) == ["answer", "menu", "choice", "branch", "digits", "menu", "hangup"]
    assert events[3]["name"] == "keypad"
    assert events[4]["digits"] == "42"
    assert menus(events) == ["start", "keypad"]


def test_pressing_3_runs_the_echo_test_until_pound_then_the_menu(call: Call) -> None:
    code, events, output = call("ivr_echo.xml")
    assert code == 0, output
    assert names(events) == ["answer", "menu", "choice", "branch", "menu", "hangup"]
    assert events[3]["name"] == "echo"
    assert menus(events) == ["start", "echo"]


def test_an_invalid_digit_returns_to_the_menu(call: Call) -> None:
    code, events, output = call("ivr_invalid.xml")
    assert code == 0, output
    assert names(events) == ["answer", "menu", "choice", "invalid", "menu", "hangup"]
    assert events[2]["digit"] == "9"
    assert menus(events) == ["start", "invalid"]


def test_no_input_re_prompts_then_says_goodbye(call: Call) -> None:
    code, events, output = call("ivr_no_input.xml")
    assert code == 0, output
    # So many silences in a row, re-prompting after each but the last.
    silences = DIALPLAN.getint("MAX_NO_INPUT")
    assert names(events) == [
        "answer",
        *["menu", "noinput"] * silences,
        "goodbye",
        "hangup",
    ]
    counts = [event["count"] for event in events if event["event"] == "noinput"]
    assert counts == [str(count) for count in range(1, silences + 1)]
    assert menus(events) == ["start", *["noinput"] * (silences - 1)]
    # 16 is a normal clearing: the IVR hung up on purpose.
    assert events[-1]["cause"] == "16"


def test_a_wrong_password_is_refused(call: Call) -> None:
    code, events, output = call("bad_auth.xml", password="not-the-password")
    assert code == 0, output
    assert events == []


def test_the_browser_endpoint_takes_no_call_from_outside_the_bridge(call: Call) -> None:
    # SIPp isn't the bridge, so the browser endpoint must not match.
    code, events, output = call("bad_auth.xml", password=TESTER_PASSWORD, caller="browser")
    assert code == 0, output
    assert events == []
