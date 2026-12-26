"""Checks that every browser call's recording reaches the owner's inbox (ADR 0037).

The calls come in through the SIP bridge, as the browser phone's do, and the call mailer sends
to Mailpit. With a real mail server in ``.env`` nothing reaches Mailpit, and these tests fail.
"""

from __future__ import annotations

import array
import io
import math
import re
import time
import wave
from collections.abc import Iterator

import pytest

from telephony_harness.bridge_client import (
    body,
    bridge,
    call_token,
    final_response,
    header,
    invite,
    request,
    sdp_answer,
)
from telephony_harness.config import TESTS
from telephony_harness.ivr_stack import (
    file_recording,
    ivr_events,
    new_test_id,
    rotate_recordings,
    run_sipp,
    sipp_run,
    wait_until_idle,
)
from telephony_harness.mailpit import attachment, call_emails

pytestmark = pytest.mark.sip

TALK_SECONDS = TESTS.getint("emails", "talk")
"""How long the browser call stays up: enough for the menu to have started."""


@pytest.fixture
def test_id(request: pytest.FixtureRequest) -> Iterator[str]:
    """A fresh id for this test's call, once the IVR has no other call up."""
    wait_until_idle()
    test_id = new_test_id()
    yield test_id
    file_recording(request.node.name, test_id)
    rotate_recordings(request.node.name)


def browser_call(test_id: str, seconds: float) -> str:
    """Calls the IVR through the bridge, hangs up after ``seconds``, returns Asterisk's call id."""
    call_id = f"{test_id}@bridge-test"
    with bridge(call_token()) as socket:
        socket.send(invite(test_id, call_id=call_id))
        answer = final_response(socket)
        assert answer.startswith("SIP/2.0 200 "), answer
        to_tag = re.search(r";tag=([^;>\s]+)", header(answer, "To") or "")
        assert to_tag, answer
        socket.send(
            request("ACK", test_id, "ivr", call_id, to_tag=to_tag[1], sdp=sdp_answer(body(answer)))
        )
        time.sleep(seconds)
        socket.send(request("BYE", test_id, "ivr", call_id, cseq=2, to_tag=to_tag[1]))
        assert final_response(socket).startswith("SIP/2.0 200 ")
    return ivr_events(test_id)[0]["call"]


def test_a_browser_call_is_emailed_with_its_recording(test_id: str) -> None:
    call = browser_call(test_id, TALK_SECONDS)
    emails = call_emails(call)
    assert len(emails) == 1, f"{len(emails)} emails about call {call}"
    [recording] = emails[0]["Attachments"]
    assert recording["ContentType"] == "audio/wav"
    with wave.open(io.BytesIO(attachment(emails[0]))) as audio:
        seconds = audio.getnframes() / audio.getframerate()
        channels, width = audio.getnchannels(), audio.getsampwidth()
        frames = audio.readframes(audio.getnframes())
    assert TALK_SECONDS - 1.5 <= seconds <= TALK_SECONDS + 2
    # Stereo: the caller on the left, the IVR on the right. This caller sends no audio, so its
    # side is silent while the IVR's menu plays on the other.
    assert (channels, width) == (2, 2)
    samples = array.array("h", frames)
    left, right = (rms(samples[side::2]) for side in (0, 1))
    assert left < 50 < right, f"left {left:.0f}, right {right:.0f}"


def rms(samples: array.array[int]) -> float:
    """The root mean square of 16-bit samples."""
    return math.sqrt(sum(sample * sample for sample in samples) / max(1, len(samples)))


def test_a_call_from_the_sip_tester_is_not_emailed(test_id: str) -> None:
    result = run_sipp(
        sipp_run("ivr_invalid.xml", test_id, port=TESTS.getint("ports", "emails_sip"))
    )
    assert result.returncode == 0, result.stdout + result.stderr
    call = ivr_events(test_id)[0]["call"]
    # The mailer looks every 2 seconds, so an email would be here by now.
    assert call_emails(call, wait=6) == []
