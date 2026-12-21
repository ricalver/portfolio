"""Presses every DTMF key, held down, through the IVR's bridge to the DTMF echo app.

SIPp places the call and the test sends the RFC 4733 events itself (see
`sip_harness.rtp_events`). tcpdump on Asterisk's interface (``ivr-capture``) then shows how
many event packets went into the bridge, from the caller, and how many came out of it, to the
echo app: for each key the two counts must be the same, and the same as what was sent.
"""

from __future__ import annotations

import re
import socket
import subprocess
import time
from pathlib import Path

import pytest

from sip_harness.ivr_stack import (
    ASTERISK,
    CAPTURE,
    DTMF_ECHO_NOTICE_LOG,
    ivr_events,
    new_test_id,
    rotate_recordings,
    sipp_run,
    start_sipp,
    wait_until_idle,
)
from sip_harness.rtp_events import (
    CLOCK_RATE,
    KEYS,
    count_by_key,
    key_presses,
    packets_per_press,
    read_events,
    send_paced,
)

pytestmark = pytest.mark.sip

SIP_PORT = 5200
"""SIPp's SIP port for this test, apart from test_ivr.py's 5100 and up."""
RTP_PORT = 5202
"""The media port in SIPp's offer: the test's own socket, which sends the key presses."""
HOLD_SECONDS = 100
"""How long SIPp stays on the line after the answer: the last pause in ivr_dtmf_echo.xml."""
MENU_WAIT = 3.0
"""Seconds into the menu prompt before the test presses 4."""
BRIDGE_WAIT = 12.0
"""Most seconds for the IVR to dial the echo app and for the app to log that it's ready."""
PRESS = 2.0
"""How long each key of the sweep is held down: a long press, 40 packets and 3 end packets."""
GAP = 3.0
"""Seconds between presses, enough for the app to say the key before the next one."""

_ANSWERED = re.compile(r"answered c=IN IP4 (?P<host>[0-9.]+) m=audio (?P<port>[0-9]+)")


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


def test_every_key_held_down_passes_through_the_bridge_unchanged(
    request: pytest.FixtureRequest, tmp_path: Path
) -> None:
    wait_until_idle()
    test_id = new_test_id(request.node.name)
    log = tmp_path / "sipp.log"
    run = sipp_run(
        "ivr_dtmf_echo.xml",
        test_id,
        SIP_PORT,
        extra=("-key", "rtp_port", str(RTP_PORT), "-trace_logs", "-log_file", str(log)),
    )
    menu_press = key_presses("4", 0.25, 0)
    sweep_length = len(KEYS) * (PRESS + GAP)
    assert MENU_WAIT + BRIDGE_WAIT + sweep_length < HOLD_SECONDS

    started = time.time()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        rtp.bind(("", RTP_PORT))
        sipp = start_sipp(run, cwd=tmp_path)
        try:
            ivr_media = wait_for_answer(log, sipp)
            time.sleep(MENU_WAIT)
            pressed_4 = time.monotonic()
            send_paced(rtp, ivr_media, menu_press)
            greeted = ivr_events(test_id, until="ready", wait=BRIDGE_WAIT, log=DTMF_ECHO_NOTICE_LOG)
            assert "ready" in [event["event"] for event in greeted], greeted
            # The same RTP stream as the 4, so its clock goes on from there.
            sweep = key_presses(
                KEYS,
                PRESS,
                GAP,
                first_sequence=len(menu_press),
                first_timestamp=round((time.monotonic() - pressed_4) * CLOCK_RATE),
            )
            send_paced(rtp, ivr_media, sweep)
            output, _ = sipp.communicate(timeout=HOLD_SECONDS + 30)
        finally:
            if sipp.poll() is None:
                sipp.kill()
    assert sipp.returncode == 0, output

    ivr = ivr_events(test_id)
    app = ivr_events(test_id, log=DTMF_ECHO_NOTICE_LOG)
    rotate_recordings(request.node.name)
    assert [event["event"] for event in ivr][:5] == ["answer", "menu", "choice", "branch", "hangup"]
    assert ivr[2]["digit"] == "4"
    assert ivr[3]["name"] == "dtmf-echo"
    assert [event["key"] for event in app if event["event"] == "key"] == list(KEYS)

    # tcpdump writes each packet as it sees it (-U), but give it a moment to land.
    time.sleep(1)
    events = list(read_events(CAPTURE, since=started))
    asterisk = socket.gethostbyname(ASTERISK.split(":")[0])
    caller = own_address(asterisk)
    echo_app = socket.gethostbyname("dtmf-echo")
    into_bridge = count_by_key(events, caller, asterisk)
    out_of_bridge = count_by_key(events, asterisk, echo_app)
    sent = {key: packets_per_press(PRESS) for key in KEYS}
    sent["4"] += packets_per_press(0.25)
    print(f"into the bridge: {dict(into_bridge)}\nout of the bridge: {dict(out_of_bridge)}")
    assert dict(into_bridge) == sent
    # The 4 ends at the IVR's menu; every key of the sweep goes on to the app, packet for packet.
    assert {key: out_of_bridge[key] for key in KEYS} == {
        key: into_bridge[key] - (packets_per_press(0.25) if key == "4" else 0) for key in KEYS
    }
