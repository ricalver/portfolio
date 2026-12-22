"""Ask the caller for a menu choice, by key press or by voice.

Run by the dialplan as ``EAGI(listen.py,<menu>,<prompt file>,<seconds>)``. It plays the prompt,
then waits for a key or a spoken choice. EAGI gives the script the caller's audio on file
descriptor 3, as 16 kHz, 16-bit, mono samples (the dialplan sets ``EAGI_AUDIO_FORMAT``, since
Vosk's model takes no less); the script streams it to the Vosk container, with
the menu's phrases as the only ones Vosk may hear. The phrases, and the key each one stands for,
are in prompts.ini, in the ``[speech:<menu>]`` section.

It sets three channel variables: ``CHOICE``, the key pressed or the one the phrase stands for,
empty when there was neither; ``CHOICE_BY``, ``dtmf`` or ``speech``; and ``CHOICE_HEARD``, the
phrase, with ``_`` for spaces.

A key works at any time, also during the prompt. Speech counts only once the prompt has ended,
so the prompt coming back from a caller's loudspeaker can't choose. If Vosk can't be reached,
keys still work.
"""

from __future__ import annotations

import asyncio
import configparser
import contextlib
import json
import os
import re
import signal
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TextIO

from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed, InvalidHandshake

from ivr_agi.agi import agi_quote, read_agi_env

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
UNKNOWN = "[unk]"
"""What Vosk writes for sounds that match no phrase, when the phrase list includes it."""
IGNORED = ("um", "uh", "hmm", UNKNOWN)
"""Sounds Vosk may hear besides the menu's phrases, which choose nothing. Without the fillers in
its list, Vosk takes "um" for "one"."""

END_OF_AUDIO = '{"eof" : 1}'
"""Tells Vosk to send its last result. Its server compares the text, spaces included."""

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
    heard: str = ""


def load_phrases(menu: str, path: Path = PROMPTS_FILE) -> dict[str, str]:
    """Returns the phrases of ``menu``, each with the key it stands for.

    Raises:
        ListenError: the menu has no phrases, or one phrase stands for two keys.
    """
    parser = configparser.ConfigParser(interpolation=None)
    parser.read(path, encoding="utf-8")
    section = f"speech:{menu}"
    if not parser.has_section(section):
        raise ListenError(f"no [{section}] section in {path}")
    phrases: dict[str, str] = {}
    for key, value in parser[section].items():
        for phrase in filter(None, (" ".join(part.lower().split()) for part in value.split(","))):
            if phrases.setdefault(phrase, key) != key:
                raise ListenError(f"{phrase!r} stands for both {phrases[phrase]} and {key}")
    return phrases


def match(text: str, phrases: Mapping[str, str]) -> Choice | None:
    """Returns the choice in Vosk's ``text``, or None if it isn't exactly one phrase.

    `IGNORED` sounds around the phrase don't matter, so "um, I'd like the echo test" counts too.
    """
    heard = " ".join(word for word in text.split() if word not in IGNORED)
    key = phrases.get(heard)
    return Choice(key, "speech", heard) if key else None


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


async def discard(audio: asyncio.StreamReader) -> None:
    """Throws the caller's audio away, so what they say later isn't stuck behind it."""
    while await audio.read(CHUNK):
        pass


async def open_vosk(phrases: Mapping[str, str], url: str = VOSK_URL) -> ClientConnection:
    """Connects to Vosk and limits it to ``phrases``."""
    vosk = await connect(url, open_timeout=CONNECT_SECONDS, close_timeout=1, proxy=None)
    config = {"sample_rate": SAMPLE_RATE, "phrase_list": [*phrases, *IGNORED]}
    await vosk.send(json.dumps({"config": config}))
    return vosk


async def stream(audio: asyncio.StreamReader, vosk: ClientConnection) -> None:
    """Sends the caller's audio to Vosk until it ends or the task is canceled."""
    while chunk := await audio.read(CHUNK):
        await vosk.send(chunk)


async def recognize(vosk: ClientConnection, phrases: Mapping[str, str]) -> Choice | None:
    """Returns the first choice Vosk hears, or None once it closes the connection."""
    async for message in vosk:
        choice = match(json.loads(message).get("text", ""), phrases)
        if choice:
            return choice
    return None


async def hear(
    waiting: asyncio.Task[str],
    audio: asyncio.StreamReader,
    vosk: ClientConnection,
    phrases: Mapping[str, str],
) -> Choice:
    """Returns what the caller says before ``waiting``, the wait for a key, ends.

    Empty when a key ended the wait or Vosk heard no phrase.
    """
    async with asyncio.TaskGroup() as group:
        streaming = group.create_task(stream(audio, vosk))
        hearing = group.create_task(recognize(vosk, phrases))
        await asyncio.wait({waiting, hearing}, return_when=asyncio.FIRST_COMPLETED)
        streaming.cancel()
        if not hearing.done() and waiting.exception() is None and not waiting.result():
            # Time is up, maybe in the middle of a word: ask for what Vosk has so far.
            await vosk.send(END_OF_AUDIO)
            await asyncio.wait({hearing}, timeout=FINAL_SECONDS)
        hearing.cancel()
    return (None if hearing.cancelled() else hearing.result()) or Choice()


async def ask(
    agi: Agi,
    audio: asyncio.StreamReader,
    phrases: Mapping[str, str],
    prompt: str,
    seconds: float,
    url: str = VOSK_URL,
) -> tuple[Choice, str]:
    """Plays ``prompt``, then waits up to ``seconds`` for a key or a spoken choice.

    Returns the choice, empty if there was none, and why speech didn't work, empty if it did.

    Raises:
        Hangup: the caller hung up.
    """
    # Connecting while the prompt plays means Vosk is ready when it ends.
    connecting = asyncio.create_task(open_vosk(phrases, url))
    discarding = asyncio.create_task(discard(audio))
    waiting: asyncio.Task[str] | None = None
    try:
        if key := await agi.key(f"STREAM FILE {agi_quote(prompt)} {agi_quote(KEYS)}"):
            return Choice(key, "dtmf"), ""
        waiting = asyncio.create_task(agi.key(f"WAIT FOR DIGIT {round(seconds * 1000)}"))
        problem = ""
        try:
            vosk = await connecting
            # Two readers can't share the audio, so the first must be gone before the next.
            discarding.cancel()
            await asyncio.wait({discarding})
            choice = await hear(waiting, audio, vosk, phrases)
            if choice.key and not waiting.done():
                # Any new command ends the wait, which then reports 1.
                agi.send("NOOP")
                await waiting
                await agi.result()
            if choice.key:
                return choice, ""
        except* (OSError, InvalidHandshake, ConnectionClosed) as errors:
            problem = f"no speech recognition from {url}: {errors.exceptions[0]!r}"
        key = await waiting
        return (Choice(key, "dtmf") if key else Choice()), problem
    finally:
        await clean_up(connecting, discarding, waiting)


async def clean_up(
    connecting: asyncio.Task[ClientConnection], *others: asyncio.Task | None
) -> None:
    """Stops the tasks and says goodbye to Vosk, if it was reached."""
    tasks = [connecting, *filter(None, others)]
    for task in tasks:
        task.cancel()
    vosk, *_ = await asyncio.gather(*tasks, return_exceptions=True)
    if isinstance(vosk, ClientConnection):
        with contextlib.suppress(ConnectionClosed):
            await vosk.send(END_OF_AUDIO)
        await vosk.close()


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
    audio = await open_pipe(AUDIO_FD)
    problem = ""
    try:
        phrases = load_phrases(menu)
    except ListenError as error:
        phrases, problem = {}, str(error)
    try:
        choice, unheard = await ask(agi, audio, phrases, prompt, float(seconds))
        commands = [
            f"SET VARIABLE CHOICE {agi_quote(choice.key)}",
            f"SET VARIABLE CHOICE_BY {agi_quote(choice.by)}",
            f"SET VARIABLE CHOICE_HEARD {agi_quote(choice.heard.replace(' ', '_'))}",
        ]
        if problem := problem or unheard:
            commands.append(f"VERBOSE {agi_quote(f'listen: {menu}: {problem}')} 1")
        for command in commands:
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
    return asyncio.run(run_eagi(env))
