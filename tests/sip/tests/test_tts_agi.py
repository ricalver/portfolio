"""Unit tests for voice/asterisk/agi/tts.py, the IVR's text to speech step; no stack needed."""

from __future__ import annotations

import importlib.util
import io
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ASTERISK = Path(__file__).resolve().parents[3] / "voice" / "asterisk"
_spec = importlib.util.spec_from_file_location("tts", ASTERISK / "agi" / "tts.py")
assert _spec
assert _spec.loader
tts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tts)

PROMPTS = ASTERISK / "config" / "prompts.ini"
DIALPLAN = ASTERISK / "config" / "extensions.conf"


def test_every_prompt_the_dialplan_uses_has_text() -> None:
    used = set(re.findall(r"Gosub\(tts,s,1\(([\w-]+)\)\)", DIALPLAN.read_text()))
    prompts = tts.load_prompts(PROMPTS)
    assert used, "the dialplan should speak at least one prompt"
    assert used <= prompts.keys()
    assert all(text.strip() for text in prompts.values())


def test_cache_key_changes_with_the_text_and_the_voice() -> None:
    key = tts.cache_key("Hello", "voice-a")
    assert key == tts.cache_key("Hello", "voice-a")
    assert key != tts.cache_key("Hello.", "voice-a")
    assert key != tts.cache_key("Hello", "voice-b")
    assert re.fullmatch(r"[0-9a-f]{32}", key)


def test_speak_converts_once_and_then_uses_the_cache(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []
    monkeypatch.setattr(tts, "synthesize", lambda text: calls.append(text) or b"RIFF")

    def fake_sox(argv: list[str], **_: object) -> subprocess.CompletedProcess[bytes]:
        assert argv[0] == "sox"
        assert argv[2:8] == ["-r", "8000", "-c", "1", "-b", "16"]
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


def test_read_agi_env_stops_at_the_blank_line() -> None:
    stream = io.StringIO("agi_request: tts.py\nagi_arg_1: menu\n\nSHOULD NOT BE READ\n")
    assert tts.read_agi_env(stream) == {"agi_request": "tts.py", "agi_arg_1": "menu"}
    assert stream.readline() == "SHOULD NOT BE READ\n"


def test_agi_quote_escapes_quotes_and_backslashes() -> None:
    assert tts.agi_quote('say "hi" \\ bye') == '"say \\"hi\\" \\\\ bye"'


def run_agi(monkeypatch: pytest.MonkeyPatch, speak: object) -> str:
    monkeypatch.setattr(tts, "load_prompts", lambda: {"menu": "Press 1"})
    monkeypatch.setattr(tts, "speak", speak)
    inp = io.StringIO("agi_arg_1: menu\n\n" + "200 result=1\n" * 2)
    out = io.StringIO()
    assert tts.run_agi(inp, out) == 0
    return out.getvalue()


def test_run_agi_sets_tts_file(monkeypatch: pytest.MonkeyPatch) -> None:
    out = run_agi(monkeypatch, lambda text: Path("/cache") / tts.cache_key(text))
    assert out == f'SET VARIABLE TTS_FILE "/cache/{tts.cache_key("Press 1")}"\n'


def test_run_agi_falls_back_to_a_beep_when_piper_is_down(monkeypatch: pytest.MonkeyPatch) -> None:
    def down(_: str) -> Path:
        raise OSError("connection refused")

    out = run_agi(monkeypatch, down).splitlines()
    assert out[0].startswith('VERBOSE "tts: menu: connection refused"')
    assert out[1] == 'SET VARIABLE TTS_FILE "beep"'
