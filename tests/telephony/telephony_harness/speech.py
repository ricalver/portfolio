"""Makes the caller's side of a spoken menu choice: Piper says the words, sox makes them G.711.

The IVR's own Piper container speaks for the caller, so the tests need no recorded voices.
"""

from __future__ import annotations

import json
import subprocess
import urllib.request
from pathlib import Path

import numpy as np

from ivr_agi import listen, tts

ULAW = ("-t", "raw", "-r", "8000", "-c", "1", "-e", "mu-law")
"""sox's options for G.711 mu-law, as phones send it."""
SLIN16 = ("-t", "raw", "-r", str(listen.SAMPLE_RATE), "-c", "1", "-b", "16", "-e", "signed-integer")
"""sox's options for the audio EAGI gives a script when ``EAGI_AUDIO_FORMAT`` is ``slin16``."""


def _sox(audio: bytes, *args: str) -> bytes:
    """Converts ``audio`` with sox."""
    return subprocess.run(["sox", *args], input=audio, capture_output=True, check=True).stdout


def say(text: str, length: float = 1.0) -> bytes:
    """Returns a WAV of ``text`` spoken by Piper, the same every time.

    Piper normally varies its voice at random, and about one "one" in forty is then too unclear
    for Vosk, so a test would fail now and then. Here its two sources of variation are off.
    """
    body = {"text": text, "length_scale": length, "noise_scale": 0, "noise_w_scale": 0}
    request = urllib.request.Request(
        f"{tts.PIPER_URL}/synthesize",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=tts.SYNTHESIZE_SECONDS) as response:
        return response.read()


def say_ulaw(text: str) -> bytes:
    """Returns ``text`` spoken by Piper, in G.711 mu-law."""
    return _sox(say(text), "-t", "wav", "-", *ULAW, "-")


def as_eagi_audio(ulaw: bytes) -> bytes:
    """Returns ``ulaw`` as Asterisk gives it to an EAGI script, with a pause at the end."""
    return _sox(ulaw, *ULAW, "-", *SLIN16, "-", "pad", "0.2", "1.5")


def echo_of(prompt: Path, delay: float, volume: float) -> bytes:
    """Returns the WAV file ``prompt`` as EAGI audio, ``delay`` seconds late and quieter."""
    ulaw = _sox(b"", str(prompt), *ULAW, "-", "vol", str(volume))
    return _sox(ulaw, *ULAW, "-", *SLIN16, "-", "pad", str(delay), "1.5")


def noise(kind: str, seconds: float) -> bytes:
    """Returns ``seconds`` of ``kind``, one of sox's noises such as "pinknoise", as EAGI audio."""
    return _sox(b"", "-n", *SLIN16, "-", "synth", str(seconds), kind, "vol", "0.1")


def over(background: bytes, voice: bytes, at: float) -> bytes:
    """Returns ``background`` with ``voice`` over it from ``at`` seconds on, both EAGI audio."""
    start = round(at * listen.SAMPLE_RATE)
    mixed = np.frombuffer(background, dtype="<i2").astype(np.int32)
    samples = np.frombuffer(voice, dtype="<i2")[: len(mixed) - start]
    mixed[start : start + len(samples)] += samples
    return mixed.clip(-32768, 32767).astype("<i2").tobytes()
