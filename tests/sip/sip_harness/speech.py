"""Makes the caller's side of a spoken menu choice: Piper says the words, sox makes them G.711.

The IVR's own Piper container speaks for the caller, so the tests need no recorded voices.
"""

from __future__ import annotations

import subprocess

from ivr_agi import tts

ULAW = ("-t", "raw", "-r", "8000", "-c", "1", "-e", "mu-law")
"""sox's options for G.711 mu-law, as phones send it."""
SLIN16 = ("-t", "raw", "-r", "16000", "-c", "1", "-b", "16", "-e", "signed-integer")
"""sox's options for the audio EAGI gives a script when ``EAGI_AUDIO_FORMAT`` is ``slin16``."""


def _sox(audio: bytes, *args: str) -> bytes:
    """Converts ``audio`` with sox."""
    return subprocess.run(["sox", *args], input=audio, capture_output=True, check=True).stdout


def say_ulaw(text: str) -> bytes:
    """Returns ``text`` spoken by Piper, in G.711 mu-law."""
    return _sox(tts.synthesize(text), "-t", "wav", "-", *ULAW, "-")


def as_eagi_audio(ulaw: bytes) -> bytes:
    """Returns ``ulaw`` as Asterisk gives it to an EAGI script, with a pause at the end."""
    return _sox(ulaw, *ULAW, "-", *SLIN16, "-", "pad", "0.2", "1.5")
