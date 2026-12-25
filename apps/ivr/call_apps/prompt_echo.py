"""Tell a caller's voice from the IVR's own prompt coming back through their loudspeaker.

Callers may talk over a prompt, so Vosk listens while it plays. On a loudspeaker the caller's
microphone can pick the prompt up again, and Vosk understands even a faint echo: the end of the
main menu, "... the DTMF echo app", would choose 4. So before the prompt's echo can come back,
Vosk is given the prompt itself, with the prompt's text as the only thing it may hear, and says
when each word is spoken. Words heard from the caller just after the prompt said them are its echo.

A phone that cancels echo still leaves a faint rest of it, which runs into the caller's words and
hides them. So while the prompt plays, `Gate` silences all that is quieter than a voice.
"""

from __future__ import annotations

import asyncio
import math
import re
import subprocess
from array import array
from collections.abc import AsyncIterable, Sequence
from dataclasses import dataclass
from pathlib import Path

from ivr_agi.config import CONFIG

_ECHO = CONFIG["prompt-echo"]
LATE_SECONDS = _ECHO.getfloat("late_seconds")
"""How long after the prompt says a word its echo may arrive."""
EARLY_SECONDS = _ECHO.getfloat("early_seconds")
"""How much earlier than the prompt's own word an echo may seem to start."""
QUIET_AFTER = _ECHO.getint("quiet_after_pieces")
"""How many pieces of audio after a loud one `Gate` still lets through."""
UNKNOWN = "[unk]"
"""What Vosk writes for sounds that match no phrase, when the phrase list includes it."""


@dataclass(frozen=True)
class Word:
    """One word Vosk heard."""

    text: str
    start: float
    """Seconds from the start of the audio."""
    confidence: float = 1.0
    """From 0 to 1."""


@dataclass(frozen=True)
class Prompt:
    """What a prompt says, and when."""

    words: tuple[Word, ...] = ()
    seconds: float = 0.0
    """How long the prompt is."""

    def may_echo(self, word: Word) -> bool:
        """Says whether the prompt had just said ``word`` when it came from the caller."""
        return any(
            said.text == word.text
            and said.start - EARLY_SECONDS <= word.start <= said.start + LATE_SECONDS
            for said in self.words
        )

    def without_echo(self, heard: Sequence[Word]) -> tuple[Word, ...]:
        """Returns the words in ``heard``, from the caller, that can't be this prompt's echo.

        Callers repeat a choice over the prompt, so one word that may be echo doesn't spoil the
        rest. A sound Vosk doesn't know does while the prompt plays, since the rest may then be
        echo that Vosk got wrong: nothing is returned.
        """
        own = tuple(word for word in heard if word.text == UNKNOWN or not self.may_echo(word))
        if any(word.text == UNKNOWN and word.start < self.seconds for word in own):
            return ()
        return own


def loudness(audio: bytes) -> float:
    """Returns the level of 16-bit samples in dB below the loudest possible, so 0 or less."""
    samples = array("h", audio[: len(audio) // 2 * 2])
    if not samples or not (power := math.sumprod(samples, samples) / len(samples)):
        return -math.inf
    return 10 * math.log10(power) - 20 * math.log10(32768)


class Gate:
    """Silences pieces of audio that are quieter than ``level``, in dB below the loudest.

    It holds each piece back until the next one comes, to let a word's soft start through too.
    """

    def __init__(self, level: float) -> None:
        """Starts with nothing held back."""
        self._level = level
        self._held = b""
        self._open = 0

    def push(self, piece: bytes) -> bytes:
        """Takes the next piece; returns the one before it, silenced or not."""
        held, self._held = self._held, piece
        if loudness(piece) >= self._level:
            # The piece before it, itself and the ones after.
            self._open = 2 + QUIET_AFTER
        if not self._open:
            return bytes(len(held))
        self._open -= 1
        return held

    def flush(self) -> bytes:
        """Returns the piece still held back, as it came."""
        held, self._held = self._held, b""
        return held


def words_of(result: dict) -> tuple[Word, ...]:
    """Returns the words in one of Vosk's results; none if it's a partial one."""
    return tuple(
        Word(word["word"], word["start"], word["conf"]) for word in result.get("result", ())
    )


def spoken_phrases(text: str) -> list[str]:
    """Splits a prompt's text where a speaker pauses, into phrases of plain words for Vosk."""
    parts = re.split(r"[.,:;!?]", text.lower())
    return [phrase for part in parts if (phrase := " ".join(re.findall(r"[a-z']+", part)))]


async def read_audio(path: Path, rate: int) -> bytes:
    """Returns a WAV file's samples at ``rate``, 16-bit mono, converted by sox."""
    raw = ["-t", "raw", "-r", str(rate), "-c", "1", "-b", "16", "-e", "signed-integer", "-"]
    done = await asyncio.to_thread(
        subprocess.run, ["sox", str(path), *raw], capture_output=True, check=True, timeout=10
    )
    return done.stdout


async def collect_words(results: AsyncIterable[dict]) -> tuple[Word, ...]:
    """Returns the words of all ``results``, in order."""
    return tuple([word async for result in results for word in words_of(result)])
