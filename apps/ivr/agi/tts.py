#!/usr/bin/env python3
"""Speak an IVR prompt through Piper and hand Asterisk the audio file.

Run by the dialplan as ``AGI(tts.py,<prompt name>)``. It looks the name up in prompts.ini,
asks the Piper container to speak the text, converts the WAV to 8 kHz mono for Asterisk and
caches it under a hash of the voice and text. The dialplan then plays ``${TTS_FILE}``.

``tts.py --warm`` speaks every prompt once, so the first call doesn't wait for Piper.

Only the Python standard library and sox are used, so the Asterisk image needs no pip.
"""

from __future__ import annotations

import configparser
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from typing import TextIO

PROMPTS_FILE = Path(os.environ.get("TTS_PROMPTS", "/etc/asterisk/prompts.ini"))
CACHE_DIR = Path(os.environ.get("TTS_CACHE", "/var/cache/asterisk/tts"))
PIPER_URL = os.environ.get("PIPER_URL", "http://piper:5000")
PIPER_VOICE = os.environ.get("PIPER_VOICE", "en_US-lessac-medium")
# Played when Piper can't be reached, so a caller still hears something.
FALLBACK_SOUND = "beep"


def load_prompts(path: Path = PROMPTS_FILE) -> dict[str, str]:
    """Returns the prompt names and texts from prompts.ini."""
    parser = configparser.ConfigParser(interpolation=None)
    parser.read(path, encoding="utf-8")
    return dict(parser["prompts"]) if parser.has_section("prompts") else {}


def cache_key(text: str, voice: str = PIPER_VOICE) -> str:
    """Names the cached file after the voice and text, so an edited prompt gets a new file."""
    return hashlib.sha256(f"{voice}\n{text}".encode()).hexdigest()[:32]


def synthesize(text: str, url: str = PIPER_URL, timeout: float = 15) -> bytes:
    """Asks Piper's HTTP server for a WAV of ``text``."""
    request = urllib.request.Request(
        f"{url}/synthesize",
        data=json.dumps({"text": text}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def speak(text: str, cache_dir: Path = CACHE_DIR) -> Path:
    """Returns the cached prompt's path without its extension, making it first if needed."""
    target = cache_dir / cache_key(text)
    wav = target.with_suffix(".wav")
    if wav.exists():
        return target
    cache_dir.mkdir(parents=True, exist_ok=True)
    audio = synthesize(text)
    with tempfile.TemporaryDirectory(dir=cache_dir) as work:
        raw = Path(work) / "raw.wav"
        converted = Path(work) / "out.wav"
        raw.write_bytes(audio)
        # Asterisk's .wav format is 8 kHz, 16-bit, mono.
        subprocess.run(
            ["sox", str(raw), "-r", "8000", "-c", "1", "-b", "16", str(converted)],
            check=True,
            capture_output=True,
        )
        # Rename last, so a call never plays a half-written file.
        converted.replace(wav)
    return target


def read_agi_env(stream: TextIO) -> dict[str, str]:
    """Reads the ``agi_*`` lines Asterisk sends before the first command."""
    env: dict[str, str] = {}
    for line in stream:
        line = line.strip()
        if not line:
            break
        key, _, value = line.partition(":")
        env[key.strip()] = value.strip()
    return env


def agi_command(command: str, out: TextIO, inp: TextIO) -> str:
    """Sends one AGI command and returns Asterisk's reply line."""
    out.write(command + "\n")
    out.flush()
    return inp.readline().strip()


def agi_quote(value: str) -> str:
    """Quotes a value for an AGI command."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def run_agi(inp: TextIO = sys.stdin, out: TextIO = sys.stdout) -> int:
    """Speaks the prompt named in the AGI request and sets ``TTS_FILE`` to the file to play.

    If the prompt can't be spoken, it logs why and plays a beep instead, so the call goes on.
    """
    env = read_agi_env(inp)
    name = env.get("agi_arg_1", "")
    try:
        text = load_prompts()[name]
        path = str(speak(text))
    except Exception as error:  # A broken prompt must not drop the call.
        agi_command(f"VERBOSE {agi_quote(f'tts: {name}: {error}')} 1", out, inp)
        path = FALLBACK_SOUND
    agi_command(f"SET VARIABLE TTS_FILE {agi_quote(path)}", out, inp)
    return 0


def warm(attempts: int = 30, delay: float = 2) -> int:
    """Speaks every prompt once, waiting for Piper to start."""
    prompts = load_prompts()
    for attempt in range(attempts):
        try:
            for text in prompts.values():
                speak(text)
            print(f"tts: {len(prompts)} prompts ready", file=sys.stderr)
            return 0
        except OSError as error:
            if attempt == attempts - 1:
                print(f"tts: Piper not ready: {error}", file=sys.stderr)
                return 1
            time.sleep(delay)
    return 1


if __name__ == "__main__":
    sys.exit(warm() if sys.argv[1:] == ["--warm"] else run_agi())
