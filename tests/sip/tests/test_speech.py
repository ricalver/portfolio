"""Says every menu phrase to Vosk, then makes menu choices by voice in a real call.

Piper speaks for the caller (`sip_harness.speech`). The audio goes through G.711 first, as a
phone's would. In the call it arrives over RTP, so a choice made by voice shows that the caller's
audio got all the way through Asterisk to Vosk, and not only the signaling.
"""

from __future__ import annotations

import asyncio
import socket
import time
from pathlib import Path

import pytest

from ivr_agi import listen
from sip_harness.ivr_stack import (
    file_recording,
    ivr_events,
    new_test_id,
    rotate_recordings,
    sipp_run,
    start_sipp,
    wait_for_answer,
    wait_until_idle,
)
from sip_harness.rtp_events import RtpCaller
from sip_harness.speech import as_eagi_audio, say_ulaw

pytestmark = pytest.mark.sip

PROMPTS = Path(listen.__file__).resolve().parents[1] / "prompts.ini"
"""The IVR's prompts and phrases, in the checkout."""
GRAMMAR = listen.load_grammar("menu", PROMPTS)
SIP_PORT = 5300
"""SIPp's SIP port for this call, apart from the other tests'."""
RTP_PORT = 5302
"""The media port in SIPp's offer: the test's own socket, which speaks."""
HOLD_SECONDS = 60
"""How long SIPp stays on the line after the answer: the last pause in ivr_speech.xml."""
CHOICE_WAIT = 25.0
"""Most seconds for a menu prompt to end and a spoken choice to be heard."""
PAUSE = 1.5
"""Seconds of silence after each try, enough for Vosk to see that the phrase has ended."""


async def heard(text: str) -> listen.Choice | None:
    """Returns the choice that the IVR's own code, and Vosk, make of ``text`` spoken aloud."""
    audio = asyncio.StreamReader()
    audio.feed_data(as_eagi_audio(await asyncio.to_thread(say_ulaw, text)))
    audio.feed_eof()
    vosk = await listen.open_vosk(GRAMMAR)
    try:
        await listen.stream(audio, vosk)
        await vosk.send(listen.END_OF_AUDIO)
        return await listen.recognize(vosk, GRAMMAR)
    finally:
        await vosk.close()


@pytest.mark.asyncio
@pytest.mark.parametrize("phrase", GRAMMAR.phrases)
async def test_vosk_hears_every_phrase_on_the_menu(phrase: str) -> None:
    assert await heard(phrase) == listen.Choice(GRAMMAR.phrases[phrase], "speech", phrase)


@pytest.mark.asyncio
async def test_a_phrase_counts_inside_a_sentence() -> None:
    choice = await heard("I would like the echo test please")
    assert choice == listen.Choice("3", "speech", "echo test")


@pytest.mark.asyncio
@pytest.mark.parametrize("phrase", GRAMMAR.ignored)
async def test_vosk_hears_no_choice_in_an_ignored_phrase(phrase: str) -> None:
    assert await heard(phrase) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["goodbye", "what is the weather like today", "one two"])
async def test_anything_else_chooses_nothing(text: str) -> None:
    assert await heard(text) is None


def choices(events: list[dict[str, str]]) -> list[tuple[str, str, str]]:
    """Returns the digit, the means and the phrase of each menu choice, in order."""
    return [(e["digit"], e["by"], e["heard"]) for e in events if e["event"] == "choice"]


def say_until_chosen(phone: RtpCaller, phrase: str, test_id: str, count: int) -> None:
    """Repeats ``phrase`` until the IVR has logged ``count`` choices.

    The menu takes speech only once its prompt has ended, and nothing on the line says when.
    """
    audio = say_ulaw(phrase)
    deadline = time.monotonic() + CHOICE_WAIT
    while len(choices(ivr_events(test_id, wait=0))) < count:
        assert time.monotonic() < deadline, f"the IVR never heard {phrase!r}"
        phone.say(audio)
        time.sleep(PAUSE)


def test_a_caller_can_choose_by_voice(request: pytest.FixtureRequest, tmp_path: Path) -> None:
    wait_until_idle()
    test_id = new_test_id()
    log = tmp_path / "sipp.log"
    run = sipp_run(
        "ivr_speech.xml",
        test_id,
        SIP_PORT,
        extra=("-key", "rtp_port", str(RTP_PORT), "-trace_logs", "-log_file", str(log)),
    )
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        rtp.bind(("", RTP_PORT))
        sipp = start_sipp(run, cwd=tmp_path)
        try:
            with RtpCaller(rtp, wait_for_answer(log, sipp)) as phone:
                say_until_chosen(phone, "sample prompt", test_id, 1)
                say_until_chosen(phone, "keypad", test_id, 2)
                output, _ = sipp.communicate(timeout=HOLD_SECONDS + 30)
        finally:
            if sipp.poll() is None:
                sipp.kill()
    events = ivr_events(test_id)
    file_recording(request.node.name, test_id)
    rotate_recordings(request.node.name)
    assert sipp.returncode == 0, output
    assert choices(events)[:2] == [("1", "speech", "sample_prompt"), ("2", "speech", "keypad")]
    branches = [event["name"] for event in events if event["event"] == "branch"]
    assert branches[:2] == ["sample", "keypad"]
