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
import urllib.error
import urllib.request
from pathlib import Path
from typing import TextIO

PROMPTS_FILE = Path(os.environ.get("TTS_PROMPTS", "/etc/asterisk/prompts.ini"))
CACHE_DIR = Path(os.environ.get("TTS_CACHE", "/var/cache/asterisk/tts"))
PIPER_URL = os.environ.get("PIPER_URL", "http://piper:5000")
PIPER_VOICE = os.environ.get("PIPER_VOICE", "en_US-lessac-medium")
# Played when a prompt can't be spoken, so a caller still hears something. The dialplan also
# sets it before running this script, in case the script itself fails.
FALLBACK_SOUND = "beep"


class TtsError(Exception):
    """A prompt couldn't be spoken. The message says which step failed and why."""


class PiperError(TtsError):
    """Piper couldn't be reached or answered with an error. Worth retrying while it starts."""


class ConversionError(TtsError):
    """sox couldn't convert Piper's audio for Asterisk. The message includes sox's output."""


class CacheError(TtsError):
    """The prompt cache couldn't be written, such as a full disk or a missing permission."""


def load_prompts(path: Path = PROMPTS_FILE) -> dict[str, str]:
    """Returns the prompt names and texts from prompts.ini."""
    parser = configparser.ConfigParser(interpolation=None)
    parser.read(path, encoding="utf-8")
    return dict(parser["prompts"]) if parser.has_section("prompts") else {}


def cache_key(text: str, voice: str = PIPER_VOICE) -> str:
    """Names the cached file after the voice and text, so an edited prompt gets a new file."""
    return hashlib.sha256(f"{voice}\n{text}".encode()).hexdigest()[:32]


def synthesize(text: str, url: str = PIPER_URL, timeout: float = 15) -> bytes:
    """Asks Piper's HTTP server for a WAV of ``text``.

    Raises:
        PiperError: Piper answered with an HTTP error, or couldn't be reached in time.
    """
    request = urllib.request.Request(
        f"{url}/synthesize",
        data=json.dumps({"text": text}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        body = error.read().decode(errors="replace").strip()
        raise PiperError(f"Piper answered {error.code} {error.reason}: {body}") from error
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        reason = getattr(error, "reason", error)
        raise PiperError(f"Piper at {url} unreachable: {reason}") from error


def convert(raw: Path, converted: Path) -> None:
    """Converts Piper's WAV to Asterisk's 8 kHz, 16-bit, mono WAV with sox.

    Raises:
        ConversionError: sox is missing or failed; the message carries its error output.
    """
    command = ["sox", str(raw), "-r", "8000", "-c", "1", "-b", "16", str(converted)]
    try:
        # Output is captured so it can go into the error below, not to hide it.
        subprocess.run(command, check=True, capture_output=True, text=True, timeout=30)
    except FileNotFoundError as error:
        raise ConversionError("sox is not installed") from error
    except subprocess.CalledProcessError as error:
        output = (error.stderr or error.stdout or "").strip() or "no output"
        raise ConversionError(f"sox exited with {error.returncode}: {output}") from error
    except subprocess.TimeoutExpired as error:
        raise ConversionError("sox took longer than 30 seconds") from error


def speak(text: str, cache_dir: Path = CACHE_DIR) -> Path:
    """Returns the cached prompt's path without its extension, making it first if needed.

    Raises:
        PiperError: from `synthesize`.
        ConversionError: from `convert`.
        CacheError: the cache directory or a file in it couldn't be written.
    """
    target = cache_dir / cache_key(text)
    wav = target.with_suffix(".wav")
    if wav.exists():
        return target
    audio = synthesize(text)
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cache_dir) as work:
            raw = Path(work) / "raw.wav"
            converted = Path(work) / "out.wav"
            raw.write_bytes(audio)
            convert(raw, converted)
            # Rename last, so a call never plays a half-written file.
            converted.replace(wav)
    except OSError as error:
        raise CacheError(f"can't write the prompt cache {cache_dir}: {error}") from error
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

    If the prompt is unknown or a `TtsError` stops it, it logs why as a warning and sets the
    beep instead, so the call goes on. Any other exception is a bug: it isn't caught, so its
    traceback reaches the container's log (``docker compose logs asterisk``), and the dialplan
    plays the beep it set beforehand.
    """
    env = read_agi_env(inp)
    name = env.get("agi_arg_1", "")
    prompts = load_prompts()
    try:
        if name not in prompts:
            raise TtsError(f"no prompt named {name!r} in {PROMPTS_FILE}")
        path = str(speak(prompts[name]))
    except TtsError as error:
        agi_command(f"VERBOSE {agi_quote(f'tts: {name}: {error}')} 1", out, inp)
        path = FALLBACK_SOUND
    agi_command(f"SET VARIABLE TTS_FILE {agi_quote(path)}", out, inp)
    return 0


def warm(attempts: int = 30, delay: float = 2) -> int:
    """Speaks every prompt once, so the first call doesn't wait for Piper.

    Only `PiperError` is retried, since Piper may still be starting. A conversion or cache
    error won't fix itself, so it stops at once. Either way the reason is printed.
    """
    prompts = load_prompts()
    for attempt in range(attempts):
        try:
            for text in prompts.values():
                speak(text)
        except PiperError as error:
            if attempt == attempts - 1:
                print(f"tts: gave up after {attempts} tries: {error}", file=sys.stderr)
                return 1
            time.sleep(delay)
        except TtsError as error:
            print(f"tts: {error}", file=sys.stderr)
            return 1
        else:
            print(f"tts: {len(prompts)} prompts ready", file=sys.stderr)
            return 0
    return 1


if __name__ == "__main__":
    sys.exit(warm() if sys.argv[1:] == ["--warm"] else run_agi())
