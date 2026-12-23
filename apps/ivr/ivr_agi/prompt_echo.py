"""Tell a caller's voice from the IVR's own prompt coming back through their loudspeaker.

Callers may talk over a prompt, so Vosk listens while it plays. On a loudspeaker the caller's
microphone can pick the prompt up again, and Vosk understands even a faint echo: the end of the
main menu, "... the DTMF echo app", would choose 4. So before the prompt's echo can come back,
Vosk is given the prompt itself, with the prompt's text as the only thing it may hear, and says
when each word is spoken. Words heard from the caller just after the prompt said them are its echo.
"""

from __future__ import annotations

import asyncio
import re
import subprocess
from collections.abc import AsyncIterable, Sequence
from dataclasses import dataclass
from pathlib import Path

ECHO_SECONDS = 1.0
"""How long after the prompt says a word its echo may arrive: out to the caller and back."""
EARLY_SECONDS = 0.3
"""How much earlier than the prompt's own word an echo may seem to start, as Vosk's times vary."""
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

    def may_echo(self, heard: Sequence[Word]) -> bool:
        """Says whether ``heard``, from the caller, may be this prompt's echo.

        True when the prompt had just said any of its words. While the prompt plays, a sound Vosk
        doesn't know is enough too, since it may be the rest of the echo: only a phrase said alone
        counts then.
        """
        return any(
            (word.text == UNKNOWN and heard[0].start < self.seconds)
            or any(
                said.text == word.text
                and said.start - EARLY_SECONDS <= word.start <= said.start + ECHO_SECONDS
                for said in self.words
            )
            for word in heard
        )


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
