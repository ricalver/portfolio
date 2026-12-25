"""Ask the caller for a menu choice, by key press or by voice.

Run by the dialplan as ``EAGI(listen.py,<menu>,<prompt file>,<seconds>)``. It plays the prompt,
then waits for a key or a spoken choice. EAGI gives the script the caller's audio on file
descriptor 3, as 16 kHz, 16-bit, mono samples (the dialplan sets ``EAGI_AUDIO_FORMAT``, since
Vosk's model takes no less); the script streams it to the Vosk container with a list of the only
phrases Vosk may hear. The list is in prompts.ini: the menu's phrases and the key each one stands
for in ``[speech:<menu>]``, and what callers may say that chooses nothing in ``[speech]``.

It sets these channel variables:

- ``CHOICE``: the key pressed, or the one the phrase stands for; empty when there was neither.
- ``CHOICE_BY``: ``dtmf`` or ``speech``.
- ``CHOICE_DURING``: ``prompt`` when the caller didn't wait for its end, or else ``wait``.
- ``CHOICE_HEARD``: the phrase, with ``_`` for spaces.
- ``CHOICE_CONFIDENCE``: how sure Vosk was of it, from 0 to 1.

Either kind of choice works at any time and stops the prompt. What may be the prompt's own echo
doesn't count (`call_apps.prompt_echo`). If Vosk can't be reached, keys still work.
"""

from __future__ import annotations

import asyncio
import configparser
import contextlib
import json
import logging
import math
import os
import re
import signal
import sys
from collections.abc import AsyncIterator, Mapping, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from subprocess import SubprocessError
from typing import TextIO

from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed, InvalidHandshake

from call_apps.prompt_echo import (
    ECHO_SECONDS,
    UNKNOWN,
    Gate,
    Prompt,
    Word,
    collect_words,
    loudness,
    read_audio,
    spoken_phrases,
    words_of,
)
from ivr_agi.agi import agi_quote, read_agi_env
from ivr_agi.tts import load_prompts

PROMPTS_FILE = Path(os.environ.get("TTS_PROMPTS", "/etc/asterisk/prompts.ini"))
VOSK_URL = os.environ.get("VOSK_URL", "ws://vosk:2700")
KEYS = "0123456789*#"
"""The keys that end the prompt or the wait."""
AUDIO_FD = 3
"""Where EAGI puts the caller's audio."""
SAMPLE_RATE = 16000
"""Samples a second in EAGI's audio."""
CHUNK = 3200
"""Bytes of audio per message to Vosk: a tenth of a second."""
CONNECT_SECONDS = 3.0
"""How long to wait for Vosk to accept the connection."""
FINAL_SECONDS = 2.0
"""How long to wait for Vosk's last result after the caller's time is up."""
INTERRUPTED = "interrupted"
"""A word Asterisk is asked to repeat, to know that the command before it has ended."""

END_OF_AUDIO = '{"eof" : 1}'
"""Tells Vosk to send its last result. Its server compares the text, spaces included."""

_log = logging.getLogger(__name__)
_RESULT = re.compile(r"^200 result=(-?\d+)")


class ListenError(Exception):
    """The menu's phrases can't be used. The message says why. Keys still work."""


class Hangup(Exception):
    """The caller hung up."""


@dataclass(frozen=True)
class Choice:
    """What the caller chose, and how."""

    key: str = ""
    by: str = ""
    during: str = ""
    heard: str = ""
    confidence: float | None = None


@dataclass(frozen=True)
class Grammar:
    """What Vosk may hear at a menu."""

    phrases: Mapping[str, str]
    """Each phrase that makes a choice, with the key it stands for."""
    ignored: tuple[str, ...] = ()
    """Phrases that choose nothing. Vosk picks the closest thing in its list, so without "um" here
    it takes "um" for "one"."""
    confidence: float = 0.0
    """How sure Vosk must be of every word of a phrase, from 0 to 1."""
    quiet: float = -math.inf
    """Sounds below this level, in dB, don't count while the prompt plays."""

    def vosk_list(self) -> list[str]:
        """Returns the phrase list for Vosk."""
        return [*self.phrases, *self.ignored, UNKNOWN]

    def match(self, words: Sequence[Word]) -> Choice | None:
        """Returns the choice in what Vosk heard, or None if it isn't exactly one choice.

        Ignored phrases and unknown sounds around it don't matter, so "um, I'd like the echo test"
        counts too. So does a choice said more than once, as callers repeat it over the menu.
        """
        # Longest first, so "repeat that" goes as a whole and not only its "repeat".
        ignored = sorted((UNKNOWN, *self.ignored), key=len, reverse=True)
        pattern = "|".join(map(re.escape, ignored))
        text = " ".join(word.text for word in words)
        heard = re.sub(rf"(?<!\S)(?:{pattern})(?!\S)", " ", text).split()
        choices = "|".join(map(re.escape, sorted(self.phrases, key=len, reverse=True)))
        if not heard or not re.fullmatch(rf"(?:(?:{choices})(?: |$))+", " ".join(heard)):
            return None
        phrases = re.findall(rf"(?<!\S)(?:{choices})(?!\S)", " ".join(heard))
        keys = {self.phrases[phrase] for phrase in phrases}
        if len(keys) != 1:
            return None
        confidence = min(word.confidence for word in words if word.text in heard)
        if confidence < self.confidence:
            return None
        return Choice(keys.pop(), "speech", "wait", phrases[0], confidence)


def split_phrases(value: str) -> list[str]:
    """Returns the phrases in a comma-separated line, in lower case and with single spaces."""
    return [phrase for part in value.split(",") if (phrase := " ".join(part.lower().split()))]


def load_grammar(menu: str, path: Path = PROMPTS_FILE) -> Grammar:
    """Returns what callers may say at ``menu``, from prompts.ini.

    Raises:
        ListenError: the menu has no phrases, or one phrase has two meanings.
    """
    parser = configparser.ConfigParser(interpolation=None)
    parser.read(path, encoding="utf-8")
    section = f"speech:{menu}"
    if not parser.has_section(section):
        raise ListenError(f"no [{section}] section in {path}")
    phrases: dict[str, str] = {}
    for key, value in parser[section].items():
        for phrase in split_phrases(value):
            if phrases.setdefault(phrase, key) != key:
                raise ListenError(f"{phrase!r} stands for both {phrases[phrase]} and {key}")
    ignored = tuple(split_phrases(parser.get("speech", "ignored", fallback="")))
    if both := phrases.keys() & set(ignored):
        raise ListenError(f"both a choice and ignored: {', '.join(sorted(both))}")
    return Grammar(
        phrases,
        ignored,
        parser.getfloat("speech", "confidence", fallback=0.0),
        parser.getfloat("speech", "quiet", fallback=-math.inf),
    )


class Agi:
    """Sends AGI commands and reads their results while other tasks run."""

    def __init__(self, replies: asyncio.StreamReader, out: TextIO) -> None:
        """Reads Asterisk's replies from ``replies`` and writes commands to ``out``."""
        self._replies = replies
        self._out = out

    def send(self, command: str) -> None:
        """Sends ``command`` without waiting for its reply."""
        self._out.write(command + "\n")
        self._out.flush()

    async def result(self) -> int:
        """Returns the number in Asterisk's next reply.

        Raises:
            Hangup: the call is over.
        """
        reply = _RESULT.match((await self._replies.readline()).decode())
        if reply is None or int(reply[1]) < 0:
            raise Hangup
        return int(reply[1])

    async def key(self, command: str) -> str:
        """Runs a command that a key can end; returns the key, or an empty string if none."""
        self.send(command)
        code = await self.result()
        return chr(code) if code else ""

    async def interrupt(self) -> None:
        """Ends the running command, whose result no one waits for any more.

        Any new command does that. An interrupted ``WAIT FOR DIGIT`` still sends its result and
        ``STREAM FILE`` doesn't, so this reads on until the new command's own reply.

        Raises:
            Hangup: the call is over.
        """
        self.send(f"GET FULL VARIABLE {agi_quote(INTERRUPTED)}")
        while f"({INTERRUPTED})" not in (reply := (await self._replies.readline()).decode()):
            result = _RESULT.match(reply)
            if result is None or int(result[1]) < 0:
                raise Hangup


async def wait_for_key(agi: Agi, prompt: str, seconds: float) -> Choice:
    """Plays ``prompt`` and waits ``seconds`` more; returns the key pressed, or an empty choice."""
    if key := await agi.key(f"STREAM FILE {agi_quote(prompt)} {agi_quote(KEYS)}"):
        return Choice(key, "dtmf", "prompt")
    if key := await agi.key(f"WAIT FOR DIGIT {round(seconds * 1000)}"):
        return Choice(key, "dtmf", "wait")
    return Choice()


async def open_vosk(phrases: Sequence[str], url: str = VOSK_URL) -> ClientConnection:
    """Connects to Vosk and limits it to ``phrases``."""
    vosk = await connect(url, open_timeout=CONNECT_SECONDS, close_timeout=1, proxy=None)
    config = {"sample_rate": SAMPLE_RATE, "phrase_list": list(phrases)}
    await vosk.send(json.dumps({"config": config}))
    return vosk


async def results(vosk: ClientConnection) -> AsyncIterator[dict]:
    """Yields Vosk's results until it closes the connection."""
    async for message in vosk:
        yield json.loads(message)


async def hear_file(audio: bytes, phrases: Sequence[str], url: str) -> tuple[Word, ...]:
    """Returns the words Vosk hears in ``audio``, limited to ``phrases``."""
    # Vosk answers every message, so the answers must be read while the audio is sent.
    async with await open_vosk(phrases, url) as vosk, asyncio.TaskGroup() as group:
        words = group.create_task(collect_words(results(vosk)))
        # Pieces as small as the caller's: Vosk can miss words after a pause inside a big one.
        for at in range(0, len(audio), CHUNK):
            await vosk.send(audio[at : at + CHUNK])
        await vosk.send(END_OF_AUDIO)
    return words.result()


async def learn_prompt(menu: str, prompt: str, grammar: Grammar, url: str = VOSK_URL) -> Prompt:
    """Returns when the prompt file ``prompt`` says each word of the text of ``menu``.

    It also has the words that Vosk takes them for when it listens for the menu's choices, as it
    does to the caller: the prompt's "to" sounds like "two". It takes a fraction of the time the
    prompt plays. The fallback beep has no words.
    """
    path = Path(f"{prompt}.wav")
    phrases = spoken_phrases(load_prompts(PROMPTS_FILE).get(menu, ""))
    if not phrases or not path.is_file():
        return Prompt()
    audio = await read_audio(path, SAMPLE_RATE)
    said, taken_for = await asyncio.gather(
        hear_file(audio, [*phrases, UNKNOWN], url), hear_file(audio, grammar.vosk_list(), url)
    )
    return Prompt(said + taken_for, len(audio) / (2 * SAMPLE_RATE))


async def stream(
    audio: asyncio.StreamReader,
    vosk: ClientConnection,
    learning: asyncio.Future[Prompt],
    quiet: float,
) -> None:
    """Sends the caller's audio to Vosk until it ends or the task is canceled.

    While the prompt or its echo can be heard, what is quieter than ``quiet`` goes as silence.
    """
    gate = Gate(quiet)
    seconds = 0.0
    loudest = -math.inf
    while chunk := await audio.read(CHUNK):
        if (level := loudness(chunk)) > loudest + 6:
            loudest = level
            _log.info("caller's audio reaches %.0f dB at %.1f s", level, seconds)
        if not learning.done() or seconds < learning.result().seconds + ECHO_SECONDS:
            chunk = gate.push(chunk)
        else:
            chunk = gate.flush() + chunk
        seconds += len(chunk) / (2 * SAMPLE_RATE)
        if chunk:
            await vosk.send(chunk)
    if rest := gate.flush():
        await vosk.send(rest)


async def recognize(
    vosk: ClientConnection, grammar: Grammar, learning: asyncio.Future[Prompt]
) -> Choice | None:
    """Returns the first choice Vosk hears, or None once it closes the connection.

    All it hears goes to the log at once, with the reason when it isn't taken.
    """
    async for result in results(vosk):
        words = words_of(result)
        if not words:
            if "text" in result:
                _log.info("heard sounds but no words")
            continue
        prompt = await learning
        choice = grammar.match(prompt.without_echo(words))
        if choice:
            verdict = f"choice {choice.key}"
        elif grammar.match(words):
            verdict = "maybe the prompt's echo"
        else:
            verdict = "no choice"
        text = " ".join(f"{word.text}@{word.start:.1f}/{word.confidence:.2f}" for word in words)
        _log.info("heard %s: %s", text, verdict)
        if choice:
            return replace(choice, during="prompt" if words[0].start < prompt.seconds else "wait")
    return None


async def hear(
    keys: asyncio.Task[Choice],
    audio: asyncio.StreamReader,
    vosk: ClientConnection,
    grammar: Grammar,
    learning: asyncio.Future[Prompt],
) -> Choice:
    """Returns what the caller says before ``keys``, the wait for a key, ends.

    Empty when a key ended the wait, also when it came together with a phrase, or when Vosk heard
    no choice.
    """
    async with asyncio.TaskGroup() as group:
        streaming = group.create_task(stream(audio, vosk, learning, grammar.quiet))
        hearing = group.create_task(recognize(vosk, grammar, learning))
        await asyncio.wait({keys, hearing}, return_when=asyncio.FIRST_COMPLETED)
        streaming.cancel()
        pressed = keys.done() and (keys.exception() is not None or keys.result().key)
        if not pressed and not hearing.done():
            # Time is up, maybe in the middle of a word: ask for what Vosk has so far.
            await vosk.send(END_OF_AUDIO)
            await asyncio.wait({hearing}, timeout=FINAL_SECONDS)
        hearing.cancel()
    return Choice() if pressed or hearing.cancelled() else hearing.result() or Choice()


async def ask(
    agi: Agi,
    audio: asyncio.StreamReader,
    grammar: Grammar,
    prompt: str,
    seconds: float,
    learning: asyncio.Task[Prompt],
    url: str = VOSK_URL,
) -> Choice:
    """Plays ``prompt`` and takes a key or a spoken choice until ``seconds`` after its end.

    Returns the choice, empty if there was none.

    Raises:
        Hangup: the caller hung up.
    """
    keys = asyncio.create_task(wait_for_key(agi, prompt, seconds))
    connecting = asyncio.create_task(open_vosk(grammar.vosk_list(), url))
    try:
        try:
            await asyncio.wait({keys, connecting}, return_when=asyncio.FIRST_COMPLETED)
            if keys.done():
                return keys.result()
            choice = await hear(keys, audio, connecting.result(), grammar, learning)
            if choice.key:
                if not keys.done():
                    # Nothing it has read is lost: a reply is taken only when it's complete.
                    keys.cancel()
                    await asyncio.wait({keys})
                    await agi.interrupt()
                return choice
        except* (OSError, InvalidHandshake, ConnectionClosed, SubprocessError) as errors:
            _log.warning("no speech recognition from %s: %r", url, errors.exceptions[0])
        return await keys
    finally:
        await clean_up(connecting, learning, keys)


async def clean_up(connecting: asyncio.Task[ClientConnection], *others: asyncio.Task) -> None:
    """Stops the tasks and says goodbye to Vosk, if it was reached."""
    tasks = [connecting, *others]
    for task in tasks:
        task.cancel()
    vosk, *_ = await asyncio.gather(*tasks, return_exceptions=True)
    if isinstance(vosk, ClientConnection):
        with contextlib.suppress(ConnectionClosed):
            await vosk.send(END_OF_AUDIO)
        await vosk.close()


def drain(fd: int) -> None:
    """Throws away what is already in the pipe ``fd``: the audio since the script was started."""
    os.set_blocking(fd, False)
    with contextlib.suppress(BlockingIOError):
        while os.read(fd, 65536):
            pass


async def open_pipe(fd: int) -> asyncio.StreamReader:
    """Returns a stream that reads the pipe ``fd``."""
    reader = asyncio.StreamReader()
    await asyncio.get_running_loop().connect_read_pipe(
        lambda: asyncio.StreamReaderProtocol(reader), os.fdopen(fd, "rb", buffering=0)
    )
    return reader


async def run_eagi(env: Mapping[str, str], out: TextIO = sys.stdout) -> int:
    """Asks for the choice the AGI request describes and sets the ``CHOICE`` variables."""
    menu, prompt, seconds = (env.get(f"agi_arg_{n}", "") for n in (1, 2, 3))
    agi = Agi(await open_pipe(sys.stdin.fileno()), out)
    try:
        grammar = load_grammar(menu)
    except ListenError as error:
        grammar = Grammar({})
        _log.warning("no spoken choices: %s", error)
    # The caller's audio and the prompt must start together, for their times to compare.
    drain(AUDIO_FD)
    audio = await open_pipe(AUDIO_FD)
    learning = asyncio.create_task(learn_prompt(menu, prompt, grammar))
    try:
        choice = await ask(agi, audio, grammar, prompt, float(seconds), learning)
        confidence = "" if choice.confidence is None else f"{choice.confidence:.2f}"
        for command in (
            f"SET VARIABLE CHOICE {agi_quote(choice.key)}",
            f"SET VARIABLE CHOICE_BY {agi_quote(choice.by)}",
            f"SET VARIABLE CHOICE_DURING {agi_quote(choice.during)}",
            f"SET VARIABLE CHOICE_HEARD {agi_quote(choice.heard.replace(' ', '_'))}",
            f"SET VARIABLE CHOICE_CONFIDENCE {agi_quote(confidence)}",
        ):
            agi.send(command)
            await agi.result()
    except Hangup:
        pass
    return 0


def main() -> int:
    """Runs the script for Asterisk; returns the exit code."""
    # Asterisk signals a hangup, but it also ends the running command, which `ask` handles.
    signal.signal(signal.SIGHUP, signal.SIG_IGN)
    # Read unbuffered, so nothing after the blank line is lost to a buffer.
    with os.fdopen(os.dup(sys.stdin.fileno()), "rb", buffering=0) as raw:
        lines = iter(lambda: raw.readline().decode(), "")
        env = read_agi_env(lines)
    # Asterisk passes stderr on to the container's log, also while a command is running.
    call = env.get("agi_uniqueid", "").replace("%", "")
    logging.basicConfig(level=logging.WARNING, format=f"IVR listen call={call} %(message)s")
    _log.setLevel(logging.INFO)
    return asyncio.run(run_eagi(env))
