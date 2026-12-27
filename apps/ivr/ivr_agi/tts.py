"""Speak an IVR prompt through Piper and hand Asterisk the audio file.

Run by the dialplan as ``AGI(tts.py,<prompt name>)``. It looks the name up in prompts.ini,
asks the Piper container to speak the text, converts the WAV to 8 kHz mono for Asterisk and
caches it under a hash of the voice and text. The dialplan then plays ``${TTS_FILE}``.

``tts.py --warm`` speaks every prompt once, so the first call doesn't wait for Piper.

Asterisk starts it through ``agi-bin/tts.py``. It uses only the Python standard library and sox.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import TextIO

from ivr_agi.agi import agi_command, agi_quote, read_agi_env
from ivr_agi.config import CONFIG

_TTS = CONFIG["tts"]
PIPER_URL = _TTS["url"]
CACHE_DIR = Path(_TTS["cache"])
LENGTH = _TTS.getfloat("length")
"""How long the voice takes to say things; 1 is Piper's own pace."""
SYNTHESIZE_SECONDS = _TTS.getfloat("synthesize_seconds")
CONVERT_SECONDS = _TTS.getfloat("convert_seconds")
# The dialplan also sets this sound before it runs this script, in case the script itself fails.
FALLBACK_SOUND = _TTS["fallback_sound"]


class TtsError(Exception):
    """A prompt couldn't be spoken. The message says which step failed and why."""


class PiperError(TtsError):
    """Piper couldn't be reached or answered with an error. Worth retrying while it starts."""


class ConversionError(TtsError):
    """sox couldn't convert Piper's audio for Asterisk. The message includes sox's output."""


class CacheError(TtsError):
    """The prompt cache couldn't be written, such as a full disk or a missing permission."""


def cache_key(text: str, length: float = LENGTH, voice: str = _TTS["voice"]) -> str:
    """Names the cached file after the voice, its pace and the text, so an edit gets a new file."""
    return hashlib.sha256(f"{voice}\n{length}\n{text}".encode()).hexdigest()[:32]


def synthesize(text: str, length: float = LENGTH, url: str = PIPER_URL) -> bytes:
    """Asks Piper's HTTP server for a WAV of ``text``, ``length`` times as long as usual.

    Raises:
        PiperError: Piper answered with an HTTP error, or couldn't be reached in time.
    """
    request = urllib.request.Request(
        f"{url}/synthesize",
        data=json.dumps({"text": text, "length_scale": length}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=SYNTHESIZE_SECONDS) as response:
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
    command = ["sox", str(raw), "-r", _TTS["sample_rate"], "-c", "1", "-b", "16", str(converted)]
    try:
        # Output is captured so it can go into the error below, not to hide it.
        subprocess.run(command, check=True, capture_output=True, text=True, timeout=CONVERT_SECONDS)
    except FileNotFoundError as error:
        raise ConversionError("sox is not installed") from error
    except subprocess.CalledProcessError as error:
        output = (error.stderr or error.stdout or "").strip() or "no output"
        raise ConversionError(f"sox exited with {error.returncode}: {output}") from error
    except subprocess.TimeoutExpired as error:
        raise ConversionError(f"sox took longer than {CONVERT_SECONDS:g} seconds") from error


def speak(text: str, length: float = LENGTH, cache_dir: Path = CACHE_DIR) -> Path:
    """Returns the cached prompt's path without its extension, making it first if needed.

    Raises:
        PiperError: from `synthesize`.
        ConversionError: from `convert`.
        CacheError: the cache directory or a file in it couldn't be written.
    """
    target = cache_dir / cache_key(text, length)
    wav = target.with_suffix(".wav")
    if wav.exists():
        return target
    audio = synthesize(text, length)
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


NUMBER = "{number}"
"""Where a prompt takes the number the dialplan passes as the AGI's second argument."""


def prompt_text(template: str, number: str) -> str:
    """Fills in a prompt's ``{number}``.

    Only whole numbers of up to three digits are spoken, so a value can't put other words in
    the IVR's voice.

    Raises:
        TtsError: The prompt needs a number and ``number`` isn't one.
    """
    if NUMBER not in template:
        return template
    if not re.fullmatch(r"\d{1,3}", number):
        raise TtsError(f"the prompt needs a number, not {number!r}")
    return template.replace(NUMBER, str(int(number)))


def run_agi(inp: TextIO = sys.stdin, out: TextIO = sys.stdout) -> int:
    """Speaks the prompt named in the AGI request and sets ``TTS_FILE`` to the file to play.

    The request's second argument fills in the prompt's ``{number}``, if it has one.

    If the prompt is unknown or a `TtsError` stops it, it logs why as a warning and sets the
    beep instead, so the call goes on. Any other exception is a bug: it isn't caught, so its
    traceback reaches the container's log (``docker compose logs asterisk``), and the dialplan
    plays the beep it set beforehand.
    """
    env = read_agi_env(inp)
    name = env.get("agi_arg_1", "")
    prompts = CONFIG["prompts"]
    try:
        if name not in prompts:
            raise TtsError(f"no prompt named {name!r} in prompts.ini")
        path = str(speak(prompt_text(prompts[name], env.get("agi_arg_2", ""))))
    except TtsError as error:
        agi_command(f"VERBOSE {agi_quote(f'tts: {name}: {error}')} 1", out, inp)
        path = FALLBACK_SOUND
    agi_command(f"SET VARIABLE TTS_FILE {agi_quote(path)}", out, inp)
    return 0


def warm(
    attempts: int = _TTS.getint("warm_attempts"),
    delay: float = _TTS.getfloat("warm_delay_seconds"),
) -> int:
    """Speaks every prompt once, so the first call doesn't wait for Piper.

    Only `PiperError` is retried, since Piper may still be starting. A conversion or cache
    error won't fix itself, so it stops at once. Either way the reason is printed.
    """
    prompts = CONFIG["prompts"]
    for attempt in range(attempts):
        try:
            # A prompt with a number is spoken at call time, once its number is known.
            for text in prompts.values():
                if NUMBER not in text:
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


def main() -> int:
    """Speaks every prompt with ``--warm``, or else the one Asterisk asks for."""
    return warm() if sys.argv[1:] == ["--warm"] else run_agi()
