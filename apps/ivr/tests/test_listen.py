"""Unit tests for menu choices by key or voice. Asterisk and Vosk are both stand-ins here."""

from __future__ import annotations

import asyncio
import io
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import pytest
from websockets.asyncio.server import ServerConnection, serve

from ivr_agi import listen

GRAMMAR = listen.Grammar(
    {"one": "1", "sample prompt": "1", "echo test": "3"}, ("um", "repeat", "repeat that")
)


class Asterisk(io.StringIO):
    """Answers AGI commands: the prompt and the wait for a key end as each test says."""

    def __init__(self, during_prompt: str = "", during_wait: str | None = "") -> None:
        """Takes the key pressed during each; None waits until another command comes."""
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
            self._waiting = False
            self._reply(1)
        if text.startswith("STREAM FILE"):
            self._reply(ord(self._during_prompt) if self._during_prompt else 0)
        elif text.startswith("WAIT FOR DIGIT"):
            if self._during_wait is None:
                self._waiting = True
            else:
                self._reply(ord(self._during_wait) if self._during_wait else 0)
        else:
            self._reply(0)
        return len(text)

    def _reply(self, result: int) -> None:
        self.replies.feed_data(f"200 result={result}\n".encode())

    def hang_up(self) -> None:
        """Ends the running command as Asterisk does when the caller hangs up."""
        self._waiting = False
        self._reply(-1)


@asynccontextmanager
async def vosk(*texts: str, last: str = "") -> AsyncIterator[tuple[str, list[dict]]]:
    """Runs a stand-in for Vosk; yields its URL and the configs it gets.

    It answers each piece of audio with the next of ``texts``, and the end of audio with ``last``.
    """
    configs: list[dict] = []

    async def handle(connection: ServerConnection) -> None:
        answers = iter(texts)
        async for message in connection:
            if message == listen.END_OF_AUDIO:
                await connection.send(json.dumps({"text": last}))
                return
            if isinstance(message, str):
                configs.append(json.loads(message)["config"])
            else:
                text = next(answers, None)
                await connection.send(
                    json.dumps({"partial": ""} if text is None else {"text": text})
                )

    async with serve(handle, "127.0.0.1", 0) as server:
        yield f"ws://127.0.0.1:{server.sockets[0].getsockname()[1]}", configs


def caller(chunks: int = 0) -> asyncio.StreamReader:
    """Returns a caller's audio, which never ends, with ``chunks`` pieces of it ready."""
    audio = asyncio.StreamReader()
    audio.feed_data(bytes(listen.CHUNK * chunks))
    return audio


async def ask(asterisk: Asterisk, url: str) -> tuple[listen.Choice, str]:
    """Asks for a choice, with audio arriving throughout."""
    audio = caller()

    async def talk() -> None:
        while True:
            audio.feed_data(bytes(listen.CHUNK))
            await asyncio.sleep(0.01)

    talking = asyncio.create_task(talk())
    try:
        async with asyncio.timeout(5):
            agi = listen.Agi(asterisk.replies, asterisk)
            return await listen.ask(agi, audio, GRAMMAR, "/cache/menu", 8, url)
    finally:
        talking.cancel()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("one", listen.Choice("1", "speech", "one")),
        ("[unk] echo test [unk]", listen.Choice("3", "speech", "echo test")),
        ("um one", listen.Choice("1", "speech", "one")),
        ("repeat that one", listen.Choice("1", "speech", "one")),
        ("repeat that", None),
        ("one echo test", None),
        ("echo", None),
        ("[unk]", None),
        ("", None),
    ],
)
def test_match_takes_exactly_one_phrase(text: str, expected: listen.Choice | None) -> None:
    assert GRAMMAR.match(text) == expected


def test_load_grammar_reads_the_phrases_and_the_ignored_ones(tmp_path: Path) -> None:
    path = tmp_path / "prompts.ini"
    path.write_text(
        "[speech]\nignored = um, Hold  on\n[speech:menu]\n1 = One,  sample   prompt,\n2 = two\n"
    )
    assert listen.load_grammar("menu", path) == listen.Grammar(
        {"one": "1", "sample prompt": "1", "two": "2"}, ("um", "hold on")
    )


@pytest.mark.parametrize(
    ("text", "problem"),
    [
        ("", "no \\[speech:menu\\] section"),
        ("[speech:menu]\n1 = a\n2 = a\n", "both 1 and 2"),
        ("[speech]\nignored = a\n[speech:menu]\n1 = a\n", "both a choice and ignored: a"),
    ],
)
def test_load_grammar_says_what_is_wrong(tmp_path: Path, text: str, problem: str) -> None:
    path = tmp_path / "prompts.ini"
    path.write_text(text)
    with pytest.raises(listen.ListenError, match=problem):
        listen.load_grammar("menu", path)


def test_every_phrase_in_the_ivr_stands_for_a_key_on_its_menu() -> None:
    path = Path(listen.__file__).resolve().parents[1] / "prompts.ini"
    assert set(listen.load_grammar("menu", path).phrases.values()) == set("1234")


@pytest.mark.asyncio
async def test_a_key_during_the_prompt_wins_at_once() -> None:
    asterisk = Asterisk(during_prompt="2")
    async with vosk("one") as (url, _):
        assert await ask(asterisk, url) == (listen.Choice("2", "dtmf"), "")
    assert asterisk.commands == ['STREAM FILE "/cache/menu" "0123456789*#"']


@pytest.mark.asyncio
async def test_a_spoken_phrase_ends_the_wait_for_a_key() -> None:
    asterisk = Asterisk(during_wait=None)
    async with vosk("[unk]", "sample prompt") as (url, configs):
        choice, problem = await ask(asterisk, url)
    assert (choice, problem) == (listen.Choice("1", "speech", "sample prompt"), "")
    assert asterisk.commands[1:] == ["WAIT FOR DIGIT 8000", "NOOP"]
    assert configs == [
        {"sample_rate": 16000, "phrase_list": [*GRAMMAR.phrases, *GRAMMAR.ignored, "[unk]"]}
    ]


@pytest.mark.asyncio
async def test_a_key_after_the_prompt_works_beside_vosk() -> None:
    async with vosk() as (url, _):
        assert await ask(Asterisk(during_wait="4"), url) == (listen.Choice("4", "dtmf"), "")


@pytest.mark.asyncio
async def test_a_phrase_cut_off_by_the_time_limit_still_counts() -> None:
    async with vosk(last="echo test") as (url, _):
        choice, _ = await ask(Asterisk(during_wait=""), url)
    assert choice == listen.Choice("3", "speech", "echo test")


@pytest.mark.asyncio
async def test_silence_chooses_nothing() -> None:
    async with vosk() as (url, _):
        assert await ask(Asterisk(during_wait=""), url) == (listen.Choice(), "")


@pytest.mark.asyncio
async def test_keys_work_and_the_reason_is_given_when_vosk_is_down() -> None:
    choice, problem = await ask(Asterisk(during_wait="3"), "ws://127.0.0.1:9")
    assert choice == listen.Choice("3", "dtmf")
    assert problem.startswith("no speech recognition from ws://127.0.0.1:9: ")


@pytest.mark.asyncio
async def test_a_hangup_while_listening_stops_the_script() -> None:
    asterisk = Asterisk(during_wait=None)
    asyncio.get_running_loop().call_later(0.2, asterisk.hang_up)
    async with vosk() as (url, _):
        with pytest.raises(listen.Hangup):
            await ask(asterisk, url)
