"""Checks that the running IVR holds to the waits and limits in the dialplan's ``[globals]``.

One call serves every test here, since the last of them takes a whole call: it runs until
``MAX_CALL_SECONDS``. SIPp places it and the test presses the keys:

1. 4, and then nothing, until the DTMF echo app gives up on the caller (``DTMF_ECHO_WAIT``).
2. 2, and one digit more than the IVR takes (``KEYPAD_DIGITS``).
3. 2, and no digits at all (``KEYPAD_WAIT``).
4. 3, the echo test, which would go on for ever: the IVR hangs up when the call's time is up.

It is marked ``slow``, so it runs before a release and not on every PR. `ivr.test_ivr` checks
``MAX_NO_INPUT``.
"""

from __future__ import annotations

import socket
import time
from collections.abc import Callable
from dataclasses import dataclass

import pytest

from telephony_harness.config import DIALPLAN, TESTS
from telephony_harness.ivr_stack import (
    file_recording,
    finish_sipp,
    ivr_events,
    new_test_id,
    rotate_recordings,
    sipp_run,
    start_sipp,
    wait_for_answer,
    wait_until_idle,
)
from telephony_harness.rtp_events import RtpCaller

pytestmark = [pytest.mark.sip, pytest.mark.slow]

_WAITS = TESTS["limits"]
CALLER_RTP_PORT = TESTS.getint("ports", "limits_rtp")
"""The media port in SIPp's offer: the test's own socket, which sends the key presses."""
SLACK = _WAITS.getfloat("slack")
"""Most seconds more than a limit that something may take to end."""
PROMPT = _WAITS.getfloat("prompt")
"""Most seconds a prompt takes, on top of the wait after it."""
BRIDGE_WAIT = DIALPLAN.getint("BRIDGE_WAIT")
MAX_CALL = DIALPLAN.getint("MAX_CALL_SECONDS")
KEYPAD_DIGITS = DIALPLAN.getint("KEYPAD_DIGITS")
KEYPAD_WAIT = DIALPLAN.getint("KEYPAD_WAIT")
DTMF_ECHO_WAIT = DIALPLAN.getint("DTMF_ECHO_WAIT")
PRESSED = ("1234567890" * 3)[: KEYPAD_DIGITS + 1]
"""One digit more than the IVR takes."""

Events = list[dict[str, str]]


@dataclass(frozen=True)
class LongCall:
    """What the one call left behind, with how long its parts took, in seconds."""

    sipp_code: int
    sipp_output: str
    ivr: Events
    app: Events
    echo_app_wait: float
    keypad_wait: float
    seconds_up: float


def named(events: Events, name: str) -> Events:
    """Returns the events called ``name``."""
    return [event for event in events if event["event"] == name]


def when(done: Callable[[], bool], wait: float) -> float:
    """Waits up to ``wait`` seconds until ``done``; returns the time."""
    deadline = time.monotonic() + wait
    while not done():
        assert time.monotonic() < deadline, f"not done in {wait} seconds"
        time.sleep(0.2)
    return time.monotonic()


@pytest.fixture(scope="module")
def long_call(request: pytest.FixtureRequest, tmp_path_factory: pytest.TempPathFactory) -> LongCall:
    """Places the call once for every test in this module."""
    wait_until_idle()
    folder = tmp_path_factory.mktemp("limits")
    test_id = new_test_id()
    log = folder / "sipp.log"
    run = sipp_run(
        "ivr_time_limit.xml",
        test_id,
        TESTS.getint("ports", "limits_sip"),
        extra=("-key", "rtp_port", str(CALLER_RTP_PORT), "-trace_logs", "-log_file", str(log)),
        timeout=MAX_CALL + 30,
    )

    def seen(name: str, count: int = 1, app: str | None = None) -> Callable[[], bool]:
        return lambda: len(named(ivr_events(test_id, until=name, wait=0, app=app), name)) >= count

    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        rtp.bind(("", CALLER_RTP_PORT))
        sipp = start_sipp(run, cwd=folder)
        try:
            ivr_media = wait_for_answer(log, run, sipp)
            answered = time.monotonic()
            with RtpCaller(rtp, ivr_media) as phone:

                def choose(key: str, branch: int) -> float:
                    """Presses ``key`` a little into the menu; returns when its branch began."""
                    when(seen("menu", branch), PROMPT)
                    time.sleep(_WAITS.getfloat("menu_wait"))
                    phone.press(key, _WAITS.getfloat("press"), 0)
                    return when(seen("branch", branch), PROMPT)

                choose("4", 1)
                ready = when(
                    seen("ready", app="dtmf-echo"), DIALPLAN.getint("BRIDGE_WAIT") + PROMPT
                )
                gave_up = when(seen("timeout", app="dtmf-echo"), DTMF_ECHO_WAIT + SLACK)

                choose("2", 2)
                time.sleep(1)
                phone.press(PRESSED, _WAITS.getfloat("press"), _WAITS.getfloat("gap"))
                when(seen("digits"), KEYPAD_WAIT + PROMPT)

                asked = choose("2", 3)
                unanswered = when(seen("digits", 2), KEYPAD_WAIT + PROMPT)

                choose("3", 4)
                output = finish_sipp(run, sipp, wait=MAX_CALL + 30)
            seconds_up = time.monotonic() - answered
        finally:
            if sipp.poll() is None:
                sipp.kill()
    name = request.path.stem
    ivr = ivr_events(test_id)
    file_recording(name, test_id)
    rotate_recordings(name)
    return LongCall(
        sipp_code=sipp.returncode,
        sipp_output=output,
        ivr=ivr,
        app=ivr_events(test_id, app="dtmf-echo"),
        echo_app_wait=gave_up - ready,
        keypad_wait=unanswered - asked,
        seconds_up=seconds_up,
    )


def test_the_echo_app_gives_up_on_a_caller_who_presses_nothing(long_call: LongCall) -> None:
    assert DTMF_ECHO_WAIT - 1 <= long_call.echo_app_wait <= DTMF_ECHO_WAIT + SLACK
    assert named(long_call.app, "key") == []
    assert named(long_call.ivr, "menu")[1]["from"] == "dtmf-echo"


def test_the_keypad_takes_so_many_digits_and_no_more(long_call: LongCall) -> None:
    assert named(long_call.ivr, "digits")[0]["digits"] == PRESSED[:KEYPAD_DIGITS]


def test_the_keypad_waits_for_a_digit_before_it_gives_up(long_call: LongCall) -> None:
    assert named(long_call.ivr, "digits")[1]["digits"] == ""
    assert KEYPAD_WAIT <= long_call.keypad_wait <= KEYPAD_WAIT + PROMPT


def test_the_ivr_hangs_up_when_the_calls_time_is_up(long_call: LongCall) -> None:
    # SIPp succeeds only when the IVR ends the call.
    assert long_call.sipp_code == 0, long_call.sipp_output
    assert MAX_CALL - 1 <= long_call.seconds_up <= MAX_CALL + SLACK
    assert [event["event"] for event in long_call.ivr][-2:] == ["branch", "hangup"]
