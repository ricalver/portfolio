"""Calls the sample IVR with SIPp and checks, from Asterisk's log, which branch ran.

The menu contract is in .claude/skills/asterisk-dialplan/SKILL.md.
"""

from __future__ import annotations

import itertools
import uuid

import pytest

from sip_harness.ivr_stack import ivr_events, run_sipp, sipp_run, wait_until_idle

pytestmark = pytest.mark.sip

_ports = itertools.count(5100)


def call(scenario: str, password: str | None = None) -> tuple[int, list[dict[str, str]], str]:
    """Places one call; returns SIPp's exit code, the IVR's events and SIPp's output."""
    wait_until_idle()
    test_id = f"{scenario.removesuffix('.xml')}-{uuid.uuid4().hex[:8]}"
    run = sipp_run(scenario, test_id, next(_ports), **({"password": password} if password else {}))
    result = run_sipp(run)
    until = "answer" if password else "hangup"
    return result.returncode, ivr_events(test_id, until=until), result.stdout + result.stderr


def names(events: list[dict[str, str]]) -> list[str]:
    return [event["event"] for event in events]


def test_pressing_1_plays_the_sample_prompt() -> None:
    code, events, output = call("ivr_sample.xml")
    assert code == 0, output
    assert {"event": "branch", "name": "sample"}.items() <= events[2].items()
    assert names(events) == ["answer", "choice", "branch", "hangup"]


def test_pressing_2_reads_back_the_digits() -> None:
    code, events, output = call("ivr_keypad.xml")
    assert code == 0, output
    digits = [event for event in events if event["event"] == "digits"]
    assert [event["digits"] for event in digits] == ["42"]
    assert "keypad" in [event.get("name") for event in events]


def test_pressing_3_runs_the_echo_test_until_pound() -> None:
    code, events, output = call("ivr_echo.xml")
    assert code == 0, output
    assert "echo" in [event.get("name") for event in events]
    assert names(events)[-1] == "hangup"


def test_an_invalid_digit_re_prompts() -> None:
    code, events, output = call("ivr_invalid.xml")
    assert code == 0, output
    assert names(events) == ["answer", "choice", "invalid", "hangup"]


def test_no_input_hangs_up() -> None:
    code, events, output = call("ivr_no_input.xml")
    assert code == 0, output
    assert names(events) == ["answer", "noinput", "hangup"]
    # 16 is a normal clearing: the IVR hung up on purpose.
    assert events[-1]["cause"] == "16"


def test_a_wrong_password_is_refused() -> None:
    code, events, output = call("bad_auth.xml", password="not-the-password")
    assert code == 0, output
    assert events == []
