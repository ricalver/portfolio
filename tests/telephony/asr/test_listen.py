"""Unit tests for menu choices by key or voice. Asterisk and Vosk are both stand-ins here."""

from __future__ import annotations

import asyncio
import io
import json
import logging
from collections.abc import AsyncIterator, Callable, Sequence
from configparser import ConfigParser
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from websockets.asyncio.server import ServerConnection, serve

from call_apps.prompt_echo import Prompt, Word
from ivr_agi import listen
from ivr_agi.agi import INTERRUPTED, Agi, Hangup

GRAMMAR = listen.Grammar(
    {"one": "1", "sample prompt": "1", "echo test": "3"}, ("um", "repeat", "repeat that"), 0.6
)
PROMPT = Prompt((Word("echo", 2.0), Word("test", 2.3)), 5.0)
"""A menu prompt of 5 seconds that says "echo test" after 2."""


class Asterisk(io.StringIO):
    """Answers AGI commands: the prompt and the wait for a key end as each test says."""

    def __init__(self, during_prompt: str | None = "", during_wait: str | None = "") -> None:
        """Takes the key pressed during each; None goes on until another command comes."""
        super().__init__()
        self.replies = asyncio.StreamReader()
        self.commands: list[str] = []
        self._during_prompt = during_prompt
        self._during_wait = during_wait
        self._waiting = False

    def write(self, text: str) -> int:
        """Takes one command and answers it."""
        self.commands.append(text.strip())
        if self._waiting:
            # Asterisk answers an interrupted WAIT FOR DIGIT, but not an interrupted STREAM FILE.
            self._waiting = False
            self._reply(1)
        if text.startswith("STREAM FILE"):
            if self._during_prompt is not None:
                self._reply(ord(self._during_prompt) if self._during_prompt else 0)
        elif text.startswith("WAIT FOR DIGIT"):
            if self._during_wait is None:
                self._waiting = True
            else:
                self._reply(ord(self._during_wait) if self._during_wait else 0)
        elif text.startswith("GET FULL VARIABLE"):
            self.replies.feed_data(f"200 result=1 ({INTERRUPTED})\n".encode())
        else:
            self._reply(0)
        return len(text)

    def _reply(self, result: int) -> None:
        self.replies.feed_data(f"200 result={result}\n".encode())

    def press(self, key: str) -> None:
        """Ends the running command with ``key``."""
        self._waiting = False
        self._reply(ord(key))

    def hang_up(self) -> None:
        """Ends the running command as Asterisk does when the caller hangs up."""
        self._waiting = False
        self._reply(-1)


def result(text: str, start: float = 9.0, confidence: float = 1.0) -> dict:
    """Returns Vosk's result for ``text``, whose words start 0.3 s apart from ``start`` on."""
    words = [
        {"word": word, "start": start + 0.3 * n, "end": start + 0.3 * n + 0.3, "conf": confidence}
        for n, word in enumerate(text.split())
    ]
    return {"result": words, "text": text}


@asynccontextmanager
async def vosk(
    *results: dict, last: dict | None = None, on_result: Callable[[], None] | None = None
) -> AsyncIterator[tuple[str, list[dict]]]:
    """Runs a stand-in for Vosk; yields its URL and the configs it gets.

    It answers each piece of audio with the next of ``results``, and the end of audio with
    ``last``. ``on_result`` runs just before each of ``results`` is sent.
    """
    configs: list[dict] = []

    async def handle(connection: ServerConnection) -> None:
        answers = iter(results)
        async for message in connection:
            if message == listen.END_OF_AUDIO:
                await connection.send(json.dumps(last or {"text": ""}))
                return
            if isinstance(message, str):
                configs.append(json.loads(message)["config"])
            elif answer := next(answers, None):
                if on_result:
                    on_result()
                await connection.send(json.dumps(answer))
            else:
                await connection.send(json.dumps({"partial": ""}))

    async with serve(handle, "127.0.0.1", 0) as server:
        yield f"ws://127.0.0.1:{server.sockets[0].getsockname()[1]}", configs


async def ask(asterisk: Asterisk, url: str, prompt: Prompt = PROMPT) -> listen.Choice:
    """Asks for a choice, with audio arriving throughout."""
    audio = asyncio.StreamReader()
    learning = asyncio.create_task(asyncio.sleep(0, prompt))

    async def talk() -> None:
        while True:
            audio.feed_data(bytes(listen.PIECE_BYTES))
            await asyncio.sleep(0.01)

    talking = asyncio.create_task(talk())
    try:
        async with asyncio.timeout(5):
            agi = Agi(asterisk.replies, asterisk)
            return await listen.ask(agi, audio, GRAMMAR, "/cache/menu", 8, learning, url)
    finally:
        talking.cancel()


def words(text: str, confidence: float = 1.0) -> tuple[Word, ...]:
    """Returns ``text`` as Vosk's words."""
    return listen.words_of(result(text, confidence=confidence))


@pytest.mark.parametrize(
    ("text", "key", "phrase"),
    [
        ("one", "1", "one"),
        ("[unk] echo test [unk]", "3", "echo test"),
        ("um one", "1", "one"),
        ("repeat that one", "1", "one"),
        ("one one um one", "1", "one"),
        ("sample prompt one", "1", "sample prompt"),
    ],
)
def test_match_finds_the_phrase_among_ignored_sounds(text: str, key: str, phrase: str) -> None:
    assert GRAMMAR.match(words(text)) == listen.Choice(key, "speech", "wait", phrase, 1.0)


@pytest.mark.parametrize("text", ["repeat that", "one echo test", "echo", "[unk]", ""])
def test_match_needs_exactly_one_phrase(text: str) -> None:
    assert GRAMMAR.match(words(text)) is None


def test_match_needs_vosk_to_be_sure_of_the_phrase_but_not_of_the_rest() -> None:
    assert GRAMMAR.match(words("one", confidence=0.59)) is None
    assert GRAMMAR.match(words("um", confidence=0.2) + words("one", confidence=0.6)) is not None


def settings(text: str) -> ConfigParser:
    """Returns ``text`` as the IVR's settings."""
    config = ConfigParser()
    config.read_string(text)
    return config


def test_load_grammar_reads_the_phrases_and_the_ignored_ones(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    config = settings(
        "[asr]\nconfidence = 0.5\n[prompt-echo]\nquiet = -45\n[speech]\nignored = um, Hold  on\n"
        "[speech:menu]\n1 = One,  sample   prompt,\n2 = two\n"
    )
    monkeypatch.setattr(listen, "CONFIG", config)
    assert listen.load_grammar("menu") == listen.Grammar(
        {"one": "1", "sample prompt": "1", "two": "2"}, ("um", "hold on"), 0.5, -45
    )


@pytest.mark.parametrize(
    ("text", "problem"),
    [
        ("", "no \\[speech:menu\\] section"),
        ("[speech:menu]\n1 = a\n2 = a\n", "both 1 and 2"),
        ("[speech]\nignored = a\n[speech:menu]\n1 = a\n", "both a choice and ignored: a"),
    ],
)
def test_load_grammar_says_what_is_wrong(
    text: str, problem: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(listen, "CONFIG", settings(text))
    with pytest.raises(listen.ListenError, match=problem):
        listen.load_grammar("menu")


def test_every_phrase_in_the_ivr_stands_for_a_key_on_its_menu() -> None:
    assert set(listen.load_grammar("menu").phrases.values()) == set("1234")


@pytest.mark.asyncio
async def test_a_key_during_the_prompt_wins_at_once() -> None:
    asterisk = Asterisk(during_prompt="2")
    async with vosk() as (url, _):
        assert await ask(asterisk, url) == listen.Choice("2", "dtmf", "prompt")
    assert asterisk.commands == ['STREAM FILE "/cache/menu" "0123456789*#"']


@pytest.mark.asyncio
async def test_a_spoken_phrase_stops_the_prompt() -> None:
    asterisk = Asterisk(during_prompt=None)
    async with vosk(result("[unk]", 0.1), result("sample prompt", 1.0)) as (url, configs):
        choice = await ask(asterisk, url)
    assert choice == listen.Choice("1", "speech", "prompt", "sample prompt", 1.0)
    assert asterisk.commands[1:] == [f'GET FULL VARIABLE "{INTERRUPTED}"']
    assert configs == [
        {
            "sample_rate": listen.SAMPLE_RATE,
            "phrase_list": [*GRAMMAR.phrases, *GRAMMAR.ignored, "[unk]"],
        }
    ]


@pytest.mark.asyncio
async def test_a_spoken_phrase_ends_the_wait_for_a_key() -> None:
    asterisk = Asterisk(during_wait=None)
    async with vosk(result("one")) as (url, _):
        choice = await ask(asterisk, url)
    assert choice == listen.Choice("1", "speech", "wait", "one", 1.0)
    # Every reply was read, so the next command gets its own.
    asterisk.replies.feed_eof()
    assert await asterisk.replies.read() == b""


@pytest.mark.asyncio
async def test_the_prompts_echo_chooses_nothing_and_the_caller_still_can(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    asterisk = Asterisk(during_prompt=None)
    async with vosk(result("echo test", 2.4), result("one", 3.5)) as (url, _):
        choice = await ask(asterisk, url)
    assert choice == listen.Choice("1", "speech", "prompt", "one", 1.0)
    assert [line for line in caplog.messages if line.startswith("heard")] == [
        "heard echo@2.4/1.00 test@2.7/1.00: maybe the prompt's echo",
        "heard one@3.5/1.00: choice 1",
    ]


@pytest.mark.asyncio
async def test_words_that_choose_nothing_are_logged(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO)
    async with vosk({"text": ""}, result("um echo", 6.5, 0.7)) as (url, _):
        asterisk = Asterisk(during_wait=None)
        asyncio.get_running_loop().call_later(0.2, asterisk.press, "\0")
        choice = await ask(asterisk, url)
    assert choice == listen.Choice()
    assert "heard sounds but no words" in caplog.messages
    assert "heard um@6.5/0.70 echo@6.8/0.70: no choice" in caplog.messages


@pytest.mark.asyncio
@pytest.mark.parametrize(("seconds", "silenced"), [(5.0, True), (0.0, False)])
async def test_faint_sounds_go_as_silence_only_while_the_prompt_plays(
    seconds: float, silenced: bool
) -> None:
    faint = b"\x20\x00" * (listen.PIECE_BYTES // 2)
    audio = asyncio.StreamReader()
    audio.feed_data(faint * 20)
    audio.feed_eof()
    learning = asyncio.get_running_loop().create_future()
    learning.set_result(Prompt(seconds=seconds))
    sent = AsyncMock()
    await listen.stream(audio, sent, learning, -40)
    pieces = [call.args[0] for call in sent.send.await_args_list]
    assert sum(map(len, pieces)) == len(faint) * 20
    assert (faint not in pieces[:-1]) is silenced


@pytest.mark.asyncio
async def test_a_key_wins_over_a_phrase_heard_at_the_same_moment() -> None:
    asterisk = Asterisk(during_wait=None)
    async with vosk(result("one"), on_result=lambda: asterisk.press("2")) as (url, _):
        choice = await ask(asterisk, url)
    assert choice == listen.Choice("2", "dtmf", "wait")


@pytest.mark.asyncio
async def test_a_key_after_the_prompt_works_beside_vosk() -> None:
    async with vosk() as (url, _):
        choice = await ask(Asterisk(during_wait="4"), url)
    assert choice == listen.Choice("4", "dtmf", "wait")


@pytest.mark.asyncio
async def test_a_phrase_cut_off_by_the_time_limit_still_counts() -> None:
    asterisk = Asterisk(during_wait=None)
    asyncio.get_running_loop().call_later(0.2, asterisk.press, "\0")
    async with vosk(last=result("echo test")) as (url, _):
        choice = await ask(asterisk, url)
    assert choice == listen.Choice("3", "speech", "wait", "echo test", 1.0)


@pytest.mark.asyncio
async def test_silence_chooses_nothing() -> None:
    async with vosk() as (url, _):
        assert await ask(Asterisk(during_wait=""), url) == listen.Choice()


@pytest.mark.asyncio
async def test_keys_work_and_the_reason_is_given_when_vosk_is_down(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    asterisk = Asterisk(during_wait=None)
    asyncio.get_running_loop().call_later(0.2, asterisk.press, "3")
    choice = await ask(asterisk, "ws://127.0.0.1:9")
    assert choice == listen.Choice("3", "dtmf", "wait")
    assert caplog.messages[0].startswith("no speech recognition from ws://127.0.0.1:9: ")


@pytest.mark.asyncio
async def test_a_hangup_while_listening_stops_the_script() -> None:
    asterisk = Asterisk(during_wait=None)
    asyncio.get_running_loop().call_later(0.2, asterisk.hang_up)
    async with vosk() as (url, _):
        with pytest.raises(Hangup):
            await ask(asterisk, url)


@pytest.mark.asyncio
async def test_learning_a_prompt_adds_what_the_menu_takes_its_words_for(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The "to" of "press one to ..." comes back as "two"."""
    (tmp_path / "menu.wav").touch()
    monkeypatch.setattr(listen, "CONFIG", settings("[prompts]\nmenu = to hear\n"))
    monkeypatch.setattr(listen, "read_audio", AsyncMock(return_value=bytes(2 * listen.SAMPLE_RATE)))

    async def hear_file(_audio: bytes, phrases: Sequence[str], _url: str) -> tuple[Word, ...]:
        return words("two") if "one" in phrases else words("to hear")

    monkeypatch.setattr(listen, "hear_file", hear_file)
    prompt = await listen.learn_prompt("menu", str(tmp_path / "menu"), GRAMMAR)
    assert prompt.seconds == 1
    assert prompt.may_echo(Word("to", 9.2))
    assert prompt.may_echo(Word("two", 9.2))
