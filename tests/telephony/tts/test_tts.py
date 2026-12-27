"""Unit tests for `ivr_agi.tts`, the IVR's text to speech step; no stack needed."""

from __future__ import annotations

import io
import json
import re
import shutil
import subprocess
import urllib.error
from pathlib import Path, PurePosixPath

import pytest

from ivr_agi import tts
from ivr_agi.config import CONFIG
from telephony_harness.config import REPO

DIALPLANS = [REPO / "apps/ivr/extensions.conf", *(REPO / "apps/ivr/call_apps").glob("*.conf")]
"""The IVR's dialplan and its apps', such as the call return app."""


def test_every_prompt_the_dialplan_uses_has_text() -> None:
    dialplan = "\n".join(path.read_text() for path in DIALPLANS)
    used = set(re.findall(r"Gosub\((?:say|tts),s,1\(([\w-]+)(?:,[^)]*)?\)\)", dialplan))
    prompts = CONFIG["prompts"]
    assert used, "the dialplan should speak at least one prompt"
    assert used <= prompts.keys()
    assert all(text.strip() for text in prompts.values())


def test_cache_key_changes_with_the_text_the_voice_and_its_pace() -> None:
    key = tts.cache_key("Hello", voice="voice-a")
    assert key == tts.cache_key("Hello", voice="voice-a")
    assert key != tts.cache_key("Hello.", voice="voice-a")
    assert key != tts.cache_key("Hello", voice="voice-b")
    assert key != tts.cache_key("Hello", tts.LENGTH + 0.1, voice="voice-a")
    assert re.fullmatch(r"[0-9a-f]{32}", key)


def test_speak_converts_once_and_then_uses_the_cache(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []
    monkeypatch.setattr(tts, "synthesize", lambda text, _: calls.append(text) or b"RIFF")

    def fake_sox(argv: list[str], **_: object) -> subprocess.CompletedProcess[bytes]:
        assert argv[0] == "sox"
        assert argv[2:8] == ["-r", CONFIG["tts"]["sample_rate"], "-c", "1", "-b", "16"]
        shutil.copy(argv[1], argv[-1])
        return subprocess.CompletedProcess(argv, 0)

    monkeypatch.setattr(tts.subprocess, "run", fake_sox)

    first = tts.speak("Press 1", cache_dir=tmp_path)
    second = tts.speak("Press 1", cache_dir=tmp_path)

    assert first == second == tmp_path / tts.cache_key("Press 1")
    assert first.with_suffix(".wav").read_bytes() == b"RIFF"
    assert calls == ["Press 1"]
    # Only the finished file is left: no half-written work files.
    assert [p.name for p in tmp_path.iterdir()] == [first.with_suffix(".wav").name]


def run_agi(monkeypatch: pytest.MonkeyPatch, speak: object) -> str:
    monkeypatch.setattr(tts, "CONFIG", {"prompts": {"menu": "Press 1"}})
    monkeypatch.setattr(tts, "speak", speak)
    inp = io.StringIO("agi_arg_1: menu\n\n" + "200 result=1\n" * 2)
    out = io.StringIO()
    assert tts.run_agi(inp, out) == 0
    return out.getvalue()


def test_run_agi_sets_tts_file(monkeypatch: pytest.MonkeyPatch) -> None:
    # Asterisk always runs on Linux, so the stub returns a POSIX path on every test platform.
    out = run_agi(monkeypatch, lambda text: PurePosixPath("/cache") / tts.cache_key(text))
    assert out == f'SET VARIABLE TTS_FILE "/cache/{tts.cache_key("Press 1")}"\n'


@pytest.mark.parametrize(
    "error",
    [
        tts.PiperError("Piper at http://piper:5000 unreachable: refused"),
        tts.ConversionError("sox exited with 2: bad header"),
        tts.CacheError("can't write the prompt cache /cache: disk full"),
    ],
    ids=["piper", "sox", "cache"],
)
def test_run_agi_logs_why_and_falls_back_to_a_beep(
    monkeypatch: pytest.MonkeyPatch, error: tts.TtsError
) -> None:
    def fail(_: str) -> Path:
        raise error

    out = run_agi(monkeypatch, fail).splitlines()
    assert out[0] == f'VERBOSE "tts: menu: {error}" 1'
    assert out[1] == 'SET VARIABLE TTS_FILE "beep"'


def test_run_agi_fills_in_the_number_the_dialplan_passes(monkeypatch: pytest.MonkeyPatch) -> None:
    spoken: list[str] = []
    monkeypatch.setattr(tts, "CONFIG", {"prompts": {"back": "Back in {number} seconds."}})
    monkeypatch.setattr(tts, "speak", lambda text: spoken.append(text) or PurePosixPath("/c/x"))
    inp = io.StringIO("agi_arg_1: back\nagi_arg_2: 015\n\n" + "200 result=1\n" * 2)
    tts.run_agi(inp, io.StringIO())
    assert spoken == ["Back in 15 seconds."]


@pytest.mark.parametrize("number", ["", "abc", "1000", "5 and more words"])
def test_a_prompt_with_a_number_refuses_anything_else(number: str) -> None:
    with pytest.raises(tts.TtsError, match="needs a number"):
        tts.prompt_text("Back in {number} seconds.", number)


def test_a_prompt_without_a_number_ignores_one() -> None:
    assert tts.prompt_text("Hello.", "15") == "Hello."


def test_the_call_return_prompt_says_its_delay() -> None:
    assert tts.NUMBER in CONFIG["prompts"]["call-return"]
    call_return = (REPO / "apps/ivr/call_apps/call-return.conf").read_text()
    assert "Gosub(say,s,1(call-return,${DELAY}))" in call_return


def test_run_agi_names_an_unknown_prompt(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(tts, "CONFIG", {"prompts": {"other": "Hi"}})
    inp = io.StringIO("agi_arg_1: menu\n\n" + "200 result=1\n" * 2)
    out = io.StringIO()
    tts.run_agi(inp, out)
    lines = out.getvalue().splitlines()
    assert lines[0].startswith("VERBOSE \"tts: menu: no prompt named 'menu'")
    assert lines[1] == 'SET VARIABLE TTS_FILE "beep"'


def test_run_agi_lets_a_bug_raise(monkeypatch: pytest.MonkeyPatch) -> None:
    def bug(_: str) -> Path:
        raise ZeroDivisionError

    with pytest.raises(ZeroDivisionError):
        run_agi(monkeypatch, bug)


def test_synthesize_reports_piper_http_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(*_: object, **__: object) -> None:
        raise urllib.error.HTTPError(
            "http://piper/synthesize", 500, "Server Error", {}, io.BytesIO(b"no voice")
        )

    monkeypatch.setattr(tts.urllib.request, "urlopen", refuse)
    with pytest.raises(tts.PiperError, match="Piper answered 500 Server Error: no voice"):
        tts.synthesize("Hi", url="http://piper")


@pytest.mark.parametrize(
    "error",
    [urllib.error.URLError("Name or service not known"), TimeoutError("timed out")],
    ids=["unreachable", "timeout"],
)
def test_synthesize_reports_an_unreachable_piper(
    monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    def fail(*_: object, **__: object) -> None:
        raise error

    monkeypatch.setattr(tts.urllib.request, "urlopen", fail)
    with pytest.raises(tts.PiperError, match="Piper at http://piper unreachable"):
        tts.synthesize("Hi", url="http://piper")


def test_convert_includes_sox_output_in_the_error(monkeypatch: pytest.MonkeyPatch) -> None:
    def sox_fails(argv: list[str], **_: object) -> None:
        raise subprocess.CalledProcessError(2, argv, stderr="sox FAIL formats: bad header")

    monkeypatch.setattr(tts.subprocess, "run", sox_fails)
    with pytest.raises(tts.ConversionError, match="sox exited with 2: sox FAIL formats"):
        tts.convert(Path("raw.wav"), Path("out.wav"))


def test_convert_reports_a_missing_sox(monkeypatch: pytest.MonkeyPatch) -> None:
    def missing(*_: object, **__: object) -> None:
        raise FileNotFoundError("sox")

    monkeypatch.setattr(tts.subprocess, "run", missing)
    with pytest.raises(tts.ConversionError, match="sox is not installed"):
        tts.convert(Path("raw.wav"), Path("out.wav"))


def test_speak_reports_an_unwritable_cache(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(tts, "synthesize", lambda *_: b"RIFF")
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("")
    with pytest.raises(tts.CacheError, match="can't write the prompt cache"):
        tts.speak("Hi", cache_dir=blocker / "cache")


def test_warm_retries_while_piper_starts(monkeypatch: pytest.MonkeyPatch) -> None:
    attempts: list[int] = []

    def speak(_: str) -> Path:
        attempts.append(1)
        if len(attempts) < 3:
            raise tts.PiperError("starting")
        return Path("x")

    monkeypatch.setattr(tts, "CONFIG", {"prompts": {"menu": "Hi"}})
    monkeypatch.setattr(tts, "speak", speak)
    assert tts.warm(attempts=5, delay=0) == 0
    assert len(attempts) == 3


def test_warm_stops_at_once_on_a_conversion_error(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    attempts: list[int] = []

    def speak(_: str) -> Path:
        attempts.append(1)
        raise tts.ConversionError("sox exited with 2: bad header")

    monkeypatch.setattr(tts, "CONFIG", {"prompts": {"menu": "Hi"}})
    monkeypatch.setattr(tts, "speak", speak)
    assert tts.warm(attempts=5, delay=0) == 1
    assert len(attempts) == 1
    assert "bad header" in capsys.readouterr().err


def test_piper_gets_the_configured_pace_and_time_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[dict, float]] = []

    def urlopen(request: urllib.request.Request, timeout: float) -> io.BytesIO:
        asked.append((json.loads(request.data), timeout))
        return io.BytesIO(b"RIFF")

    monkeypatch.setattr(tts.urllib.request, "urlopen", urlopen)
    tts.synthesize("Hi")
    settings = CONFIG["tts"]
    assert asked == [
        (
            {"text": "Hi", "length_scale": settings.getfloat("length")},
            settings.getfloat("synthesize_seconds"),
        )
    ]
