"""Says every menu phrase to Vosk, then talks over the menu in a real call.

Piper speaks for the caller (`telephony_harness.speech`). The audio goes through G.711 first, as a
phone's would. In the call it arrives over RTP, so a choice made by voice shows that the caller's
audio got all the way through Asterisk to Vosk, and not only the signaling. The menu's own echo,
as from a caller's loudspeaker, must choose nothing.
"""

from __future__ import annotations

import asyncio
import socket
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest

from call_apps.prompt_echo import Prompt
from ivr_agi import listen, tts
from ivr_agi.config import CONFIG
from telephony_harness.config import TESTS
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
from telephony_harness.speech import as_eagi_audio, echo_of, noise, over, say, say_ulaw

pytestmark = pytest.mark.sip

type Address = tuple[str, int]
"""A host and port."""

GRAMMAR = listen.load_grammar("menu")
_WAITS = TESTS["speech"]
SIP_PORT = TESTS.getint("ports", "speech_sip")
"""SIPp's SIP port for this call, apart from the other tests'."""
RTP_PORT = TESTS.getint("ports", "speech_rtp")
"""The media port in SIPp's offer: the test's own socket, which speaks."""
HOLD_SECONDS = _WAITS.getint("hold")
"""How long SIPp stays on the line after the answer."""
CHOICE_WAIT = _WAITS.getfloat("choice_wait")
"""Most seconds for another prompt to end and a spoken choice to be heard."""
NO_INPUT_WAIT = _WAITS.getfloat("no_input_wait")
"""Most seconds for the menu and its wait for a choice to pass."""
PAUSE = _WAITS.getfloat("pause")
"""Seconds of silence after each try, enough for Vosk to see that the phrase has ended."""


async def choice_in(
    caller: bytes, learning: asyncio.Task[Prompt] | None = None
) -> listen.Choice | None:
    """Returns the choice that the IVR's own code, and Vosk, make of the EAGI audio ``caller``.

    ``learning`` is the prompt it plays meanwhile, none by default.
    """
    if learning is None:
        learning = asyncio.create_task(asyncio.sleep(0, Prompt()))
    audio = asyncio.StreamReader()
    audio.feed_data(caller)
    audio.feed_eof()
    vosk = await listen.open_vosk(GRAMMAR.vosk_list())
    try:
        async with asyncio.TaskGroup() as group:
            choice = group.create_task(listen.recognize(vosk, GRAMMAR, learning))
            await listen.stream(audio, vosk, learning, GRAMMAR.quiet)
            await vosk.send(listen.END_OF_AUDIO)
        return choice.result()
    finally:
        await vosk.close()


async def heard(text: str) -> tuple[str, str] | None:
    """Returns the key and the phrase the IVR hears in ``text`` spoken aloud, if any."""
    choice = await choice_in(as_eagi_audio(await asyncio.to_thread(say_ulaw, text)))
    return choice and (choice.key, choice.heard)


@pytest.mark.asyncio
@pytest.mark.parametrize("phrase", GRAMMAR.phrases)
async def test_vosk_hears_every_phrase_on_the_menu(phrase: str) -> None:
    assert await heard(phrase) == (GRAMMAR.phrases[phrase], phrase)


@pytest.mark.asyncio
async def test_a_phrase_counts_inside_a_sentence() -> None:
    assert await heard("I would like the echo test please") == ("3", "echo test")


@pytest.mark.asyncio
@pytest.mark.parametrize("phrase", GRAMMAR.ignored)
async def test_vosk_hears_no_choice_in_an_ignored_phrase(phrase: str) -> None:
    assert await heard(phrase) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("text", ["goodbye", "what is the weather like today", "one two"])
async def test_anything_else_chooses_nothing(text: str) -> None:
    assert await heard(text) is None


@pytest.fixture(scope="module")
def menu(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """The menu as Piper says it, in a WAV file."""
    path = tmp_path_factory.mktemp("prompt") / "menu.wav"
    path.write_bytes(say(CONFIG["prompts"]["menu"], tts.LENGTH))
    return path


@pytest.mark.asyncio
@pytest.mark.parametrize("volume", [1, 0.1, 0.02])
@pytest.mark.parametrize("delay", [0, 0.3, 0.6])
async def test_the_menus_own_echo_chooses_nothing(menu: Path, delay: float, volume: float) -> None:
    """A caller on a loudspeaker: the menu comes back, later and quieter."""
    learning = asyncio.create_task(listen.learn_prompt("menu", str(menu.with_suffix("")), GRAMMAR))
    assert await choice_in(echo_of(menu, delay, volume), learning) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("volume", [0.003, 0.01])
@pytest.mark.parametrize(("phrase", "at"), [("one", 1.0), ("two", 7.0), ("echo app", 4.0)])
async def test_a_caller_is_heard_over_what_is_left_of_the_echo(
    menu: Path, phrase: str, at: float, volume: float
) -> None:
    """A browser cancels most of the echo, and what is left must not hide the caller's words."""
    learning = asyncio.create_task(listen.learn_prompt("menu", str(menu.with_suffix("")), GRAMMAR))
    caller = over(echo_of(menu, 0.2, volume), as_eagi_audio(say_ulaw(phrase)), at)
    choice = await choice_in(caller, learning)
    assert choice is not None
    assert (choice.key, choice.during) == (GRAMMAR.phrases[phrase], "prompt")


@pytest.mark.asyncio
@pytest.mark.parametrize("phrase", ["one", "two", "four", "keypad"])
async def test_a_caller_who_repeats_a_choice_over_the_menu_is_heard(
    menu: Path, phrase: str
) -> None:
    """With so little time between that Vosk takes it all as one sentence."""
    learning = asyncio.create_task(listen.learn_prompt("menu", str(menu.with_suffix("")), GRAMMAR))
    caller, voice = echo_of(menu, 0.2, 0.01), as_eagi_audio(say_ulaw(phrase))
    for at in range(1, 6):
        caller = over(caller, voice, at)
    choice = await choice_in(caller, learning)
    assert choice is not None
    assert (choice.key, choice.during) == (GRAMMAR.phrases[phrase], "prompt")


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["whitenoise", "pinknoise", "brownnoise"])
async def test_noise_chooses_nothing(kind: str) -> None:
    assert await choice_in(noise(kind, seconds=5)) is None


def choices(events: list[dict[str, str]]) -> list[dict[str, str]]:
    """Returns the menu choices, in order."""
    return [event for event in events if event["event"] == "choice"]


def say_until_chosen(phone: RtpCaller, phrase: str, test_id: str, count: int) -> None:
    """Repeats ``phrase`` until the IVR has logged ``count`` choices.

    Another prompt may be playing first, and nothing on the line says when the menu starts.
    """
    audio = say_ulaw(phrase)
    deadline = time.monotonic() + CHOICE_WAIT
    while len(choices(ivr_events(test_id, wait=0))) < count:
        assert time.monotonic() < deadline, f"the IVR never heard {phrase!r}"
        phone.say(audio)
        time.sleep(PAUSE)


@contextmanager
def speech_call(test_name: str, folder: Path) -> Iterator[tuple[str, socket.socket, Address]]:
    """Calls the IVR; yields the test id, the caller's media socket and the IVR's RTP address.

    The call ends with the block, and its recording is kept under ``test_name``.
    """
    wait_until_idle()
    test_id = new_test_id()
    log = folder / "sipp.log"
    run = sipp_run(
        "ivr_speech.xml",
        test_id,
        SIP_PORT,
        extra=("-key", "rtp_port", str(RTP_PORT), "-trace_logs", "-log_file", str(log)),
        hold=HOLD_SECONDS,
    )
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rtp:
        rtp.bind(("", RTP_PORT))
        sipp = start_sipp(run, cwd=folder)
        try:
            yield test_id, rtp, wait_for_answer(log, run, sipp)
            output = finish_sipp(run, sipp, wait=HOLD_SECONDS + 30)
        finally:
            if sipp.poll() is None:
                sipp.kill()
    ivr_events(test_id)
    file_recording(test_name, test_id)
    rotate_recordings(test_name)
    assert sipp.returncode == 0, output


def test_a_caller_can_talk_over_the_menu(request: pytest.FixtureRequest, tmp_path: Path) -> None:
    with speech_call(request.node.name, tmp_path) as (test_id, rtp, ivr), RtpCaller(rtp, ivr) as me:
        say_until_chosen(me, "sample prompt", test_id, 1)
        say_until_chosen(me, "keypad", test_id, 2)
    events = ivr_events(test_id)
    first, second = choices(events)[:2]
    assert (first["digit"], first["by"], first["heard"]) == ("1", "speech", "sample_prompt")
    assert (second["digit"], second["by"], second["heard"]) == ("2", "speech", "keypad")
    assert first["during"] == second["during"] == "prompt"
    branches = [event["name"] for event in events if event["event"] == "branch"]
    assert branches[:2] == ["sample", "keypad"]


def test_a_loudspeaker_chooses_nothing_in_a_call(
    request: pytest.FixtureRequest, tmp_path: Path
) -> None:
    """The caller's phone sends all it hears straight back, as loud as it came."""
    with (
        speech_call(request.node.name, tmp_path) as (test_id, rtp, ivr),
        RtpCaller(rtp, ivr, loudspeaker=True) as phone,
    ):
        ivr_events(test_id, wait=NO_INPUT_WAIT, until="noinput")
        # The echo test keeps the IVR on the line until SIPp hangs up. The menu takes the key once
        # the IVR has said that it heard no choice.
        deadline = time.monotonic() + CHOICE_WAIT
        while not choices(ivr_events(test_id, wait=0)):
            assert time.monotonic() < deadline, "the IVR never got the key"
            phone.press("3", duration=0.2, gap=1)
    events = ivr_events(test_id)
    assert any(event["event"] == "noinput" for event in events)
    assert [(e["digit"], e["by"]) for e in choices(events)] == [("3", "dtmf")]
