"""Holds down every DTMF key through the IVR's bridge to the DTMF echo app, then presses 0.

One call serves every test here. SIPp places it and the test sends the RFC 4733 events itself
(see `sip_harness.rtp_events`): 4 at the menu, then 1 to 9, ``*``, ``#`` and A to D, each held
down, and 0 last, which the IVR keeps to hang up the app's leg. The IVR stays in the call the
whole time and records it. The echo app runs in the same Asterisk, which calls it over
loopback. tcpdump on Asterisk's interfaces (``ivr-capture``) shows the event packets that went
into the bridge, from the caller, and came out of it, to the echo app: the leg the capture's SIP
names with From ivr-bridge, To echo and this call's test id.
"""

from __future__ import annotations

import re
import socket
import subprocess
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pytest

from sip_harness.audio import longest_silence, read_samples
from sip_harness.ivr_stack import (
    ASTERISK,
    CAPTURE,
    RECORDINGS,
    file_recording,
    ivr_events,
    new_test_id,
    rotate_recordings,
    sipp_run,
    start_sipp,
    wait_until_idle,
)
from sip_harness.rtp_events import (
    CLOCK_RATE,
    RtpCaller,
    between,
    count_by_key,
    echo_leg,
    packets_per_press,
    ports,
    presses,
    read_events,
    read_sip,
)

pytestmark = pytest.mark.sip

SIP_PORT = 5200
"""SIPp's SIP port for this call, apart from test_ivr.py's 5100 and up."""
RTP_PORT = 5202
"""The media port in SIPp's offer: the test's own socket, which sends the key presses."""
HOLD_SECONDS = 100
"""How long SIPp stays on the line after the answer: the last pause in ivr_dtmf_echo.xml."""
MENU_WAIT = 3.0
"""Seconds into the menu prompt before the test presses 4."""
BRIDGE_WAIT = 12.0
"""Most seconds for the IVR to dial the echo app and for the app to log that it's ready."""
PRESS = 2.0
"""How long each key is held down."""
GAP = 3.0
"""Seconds between presses, enough for the app to say the key before the next one."""
ECHOED = "123456789*#ABCD"
"""The keys the app should say back, in the order they're pressed."""
HANG_UP_KEY = "0"
"""Pressed last: the IVR hangs up the app's leg (end-echo-leg in features.conf)."""
MAX_DEAD_AIR = 6.0
"""Longest silence the recording may hold, in seconds; the longest gap between prompts is less."""
MIN_RELAY_RATIO = 0.05
"""Fewest packets out of the bridge per packet in, for each key. Asterisk sends each key as a
new event of its own (5 packets for a 2 s press that came in as 43), so the counts can't be
equal; this only checks they're of the same order."""
APP = "dtmf-echo"
"""The ``app=`` the echo app's notices carry, in the IVR's own log."""
RECORDING_SLACK = 3.0
"""Seconds the recording's length may differ from how long the call was up."""

_ANSWERED = re.compile(r"answered c=IN IP4 (?P<host>[0-9.]+) m=audio (?P<port>[0-9]+)")


@dataclass(frozen=True)
class EchoCall:
    """What the one call through the bridge left behind."""

    test_id: str
    seconds_up: float
    sipp_code: int
    sipp_output: str
    ivr: list[dict[str, str]]
    app: list[dict[str, str]]
    into_bridge: Counter[str]
    out_of_bridge: Counter[str]
    pressed: list[tuple[str, int]]
    relayed: list[tuple[str, int]]
    packets_in: list[tuple[str, int]]
    packets_out: list[tuple[str, int]]


def wait_for_answer(log: Path, sipp: subprocess.Popen[str], wait: float = 20) -> tuple[str, int]:
    """Returns where the IVR wants its RTP, once SIPp has logged the answer."""
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline and sipp.poll() is None:
        match = _ANSWERED.search(log.read_text()) if log.exists() else None
        if match:
            return match["host"], int(match["port"])
        time.sleep(0.2)
    sipp.kill()
    output, _ = sipp.communicate()
    raise AssertionError(f"SIPp logged no answer (exit {sipp.returncode}):\n{output}")


def own_address(peer: str) -> str:
    """Returns this container's address on the network it shares with ``peer``."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect((peer, 5060))
        return probe.getsockname()[0]


@pytest.fixture(scope="module")
def echo_call(tmp_path_factory: pytest.TempPathFactory) -> EchoCall:
    """Places the call once for every test in this module."""
    wait_until_idle()
    folder = tmp_path_factory.mktemp("dtmf_echo")
    test_id = new_test_id()
    log = folder / "sipp.log"
    run = sipp_run(
        "ivr_dtmf_echo.xml",
        test_id,
        SIP_PORT,
        extra=("-key", "rtp_port", str(RTP_PORT), "-trace_logs", "-log_file", str(log)),
    )
    keys = ECHOED + HANG_UP_KEY
    assert MENU_WAIT + BRIDGE_WAIT + len(keys) * (PRESS + GAP) < HOLD_SECONDS

    started = time.time()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        rtp.bind(("", RTP_PORT))
        sipp = start_sipp(run, cwd=folder)
        try:
            ivr_media = wait_for_answer(log, sipp)
            answered = time.monotonic()
            with RtpCaller(rtp, ivr_media) as phone:
                time.sleep(MENU_WAIT)
                phone.press("4", 0.25, 0)
                greeted = ivr_events(test_id, until="ready", wait=BRIDGE_WAIT, app=APP)
                assert "ready" in [event["event"] for event in greeted], greeted
                phone.press(keys, PRESS, GAP)
                output, _ = sipp.communicate(timeout=HOLD_SECONDS + 30)
            seconds_up = time.monotonic() - answered
        finally:
            if sipp.poll() is None:
                sipp.kill()

    ivr = ivr_events(test_id)
    app = ivr_events(test_id, app=APP)
    # tcpdump writes each packet as it sees it (-U), but give it a moment to land.
    time.sleep(1)
    events = list(read_events(CAPTURE, since=started))
    leg = echo_leg(read_sip(CAPTURE, since=started), test_id)
    assert leg is not None, "no INVITE from ivr-bridge to echo for this call in the capture"
    asterisk = socket.gethostbyname(ASTERISK.split(":")[0])
    into_bridge = between(own_address(asterisk), asterisk)
    out_of_bridge = ports(leg.ivr_port, leg.app_port)
    call = EchoCall(
        test_id=test_id,
        seconds_up=seconds_up,
        sipp_code=sipp.returncode,
        sipp_output=output,
        ivr=ivr,
        app=app,
        into_bridge=count_by_key(events, into_bridge),
        out_of_bridge=count_by_key(events, out_of_bridge),
        pressed=presses(events, into_bridge),
        relayed=presses(events, out_of_bridge),
        packets_in=packets_per_press(events, into_bridge),
        packets_out=packets_per_press(events, out_of_bridge),
    )
    # Shown with -rP: how many packets each press took on the way in and on the way out.
    print(f"packets per press, in: {call.packets_in}\npackets per press, out: {call.packets_out}")
    return call


def test_the_call_runs_to_the_end(echo_call: EchoCall) -> None:
    assert echo_call.sipp_code == 0, echo_call.sipp_output


def test_the_app_says_every_key_but_0_in_order(echo_call: EchoCall) -> None:
    assert [event["key"] for event in echo_call.app if event["event"] == "key"] == list(ECHOED)


def test_every_key_leaves_the_bridge_once_held_as_long_as_it_came_in(echo_call: EchoCall) -> None:
    menu_4, *pressed, hang_up = echo_call.pressed
    assert (menu_4[0], hang_up[0]) == ("4", HANG_UP_KEY)
    assert [key for key, _ in pressed] == list(ECHOED)
    assert echo_call.relayed == pressed


def test_each_key_leaves_the_bridge_in_about_as_many_packets_as_came_in(
    echo_call: EchoCall,
) -> None:
    _menu_4, *came_in, _hang_up = echo_call.packets_in
    assert [key for key, _ in echo_call.packets_out] == [key for key, _ in came_in]
    for (key, packets_in), (_, packets_out) in zip(came_in, echo_call.packets_out, strict=True):
        assert packets_in * MIN_RELAY_RATIO <= packets_out <= packets_in, (
            key,
            packets_in,
            packets_out,
        )


def test_no_other_event_codes_cross_the_bridge(echo_call: EchoCall) -> None:
    assert set(echo_call.into_bridge) == set(ECHOED + HANG_UP_KEY)
    assert set(echo_call.out_of_bridge) == set(ECHOED)


def test_0_ends_the_app_leg_and_the_caller_is_back_at_the_menu(echo_call: EchoCall) -> None:
    ivr = [event for event in echo_call.ivr if event["event"] in {"bridged", "menu"}]
    assert [event["event"] for event in ivr][:3] == ["menu", "bridged", "menu"]
    assert ivr[1]["status"] == "ANSWER"
    assert ivr[2]["from"] == "dtmf-echo"
    assert "hangup" in [event["event"] for event in echo_call.app]


def test_0_stays_in_the_ivr_and_never_reaches_the_app(echo_call: EchoCall) -> None:
    assert echo_call.into_bridge[HANG_UP_KEY] > 0
    assert echo_call.out_of_bridge[HANG_UP_KEY] == 0


def test_the_recording_runs_through_the_bridge_without_dead_air(echo_call: EchoCall) -> None:
    assert RECORDINGS is not None, "recording is off: set IVR_RECORDINGS (compose.test.yaml)"
    recorded = RECORDINGS / f"{echo_call.test_id}.wav"
    deadline = time.monotonic() + 10
    while not recorded.exists() and time.monotonic() < deadline:
        time.sleep(0.5)
    recording = file_recording("test_dtmf_echo", echo_call.test_id)
    assert recording is not None, f"no recording {recorded.name}"
    rate, samples = read_samples(recording)
    rotate_recordings("test_dtmf_echo")
    # Asterisk sends no audio while a key is down, so the recording lacks those seconds.
    held = sum(ticks for _, ticks in echo_call.pressed) / CLOCK_RATE
    assert samples.size / rate == pytest.approx(echo_call.seconds_up - held, abs=RECORDING_SLACK)
    assert longest_silence(rate, samples) <= MAX_DEAD_AIR
