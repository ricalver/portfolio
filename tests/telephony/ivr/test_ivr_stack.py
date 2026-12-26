"""Unit tests for the IVR stack helpers in `ivr_stack`; no stack needed."""

from __future__ import annotations

import os
import subprocess
import uuid
from pathlib import Path

import pytest

from telephony_harness.ivr_stack import (
    ASTERISK,
    SCENARIOS,
    calls_in_progress,
    file_recording,
    new_test_id,
    newest_recordings,
    parse_ivr_events,
    promote_references,
    read_log,
    recording_prefix,
    reference_path,
    rotate_recordings,
    run_sipp,
    sipp_run,
)

# Lines as Asterisk logs them: the "Executing" echo of Log() must not count twice.
LOG = "\n".join(
    [
        "[14:12:21] NOTICE[132][C-1]: Ext. ivr:3 @ ivr: IVR call=1.0 test=a event=answer",
        '    -- Executing [ivr@ivr:9] Log("PJSIP/t-0", "NOTICE,IVR call=1.0 test=a event=choice")',
        "[14:12:22] NOTICE[132][C-1]: Ext. ivr:9 @ ivr: IVR call=1.0 test=a event=choice digit=1",
        "[14:12:22] NOTICE[140][C-2]: Ext. ivr:3 @ ivr: IVR call=2.0 test=b event=answer",
    ]
)


def test_parse_ivr_events_keeps_only_notices_for_the_test() -> None:
    assert parse_ivr_events(LOG, "a") == [
        {"call": "1.0", "test": "a", "event": "answer"},
        {"call": "1.0", "test": "a", "event": "choice", "digit": "1"},
    ]


def test_parse_ivr_events_reads_an_apps_notices_apart_from_the_ivrs() -> None:
    log = (
        "[14:12:01] NOTICE[1][C-1]: Ext. ivr:1 @ ivr: IVR call=1.0 test=a event=answer\n"
        "[14:12:02] NOTICE[2][C-2]: Ext. echo:1 @ dtmf-echo: IVR app=dtmf-echo call=2.0 test=a "
        "event=answer"
    )
    assert [event["call"] for event in parse_ivr_events(log, "a")] == ["1.0"]
    assert [event["call"] for event in parse_ivr_events(log, "a", "dtmf-echo")] == ["2.0"]


def test_parse_ivr_events_ignores_other_tests() -> None:
    assert [event["call"] for event in parse_ivr_events(LOG, "b")] == ["2.0"]
    assert parse_ivr_events(LOG, "missing") == []


def test_sipp_run_tags_the_call_and_uses_its_own_port() -> None:
    argv = sipp_run("ivr_sample.xml", "t-1", 5123, password="pw").argv()
    assert argv[0] == "sipp"
    assert argv[-1] == ASTERISK
    assert argv[argv.index("-key") + 1 : argv.index("-key") + 3] == ["test_id", "t-1"]
    assert argv[argv.index("-p") + 1] == "5123"
    assert argv[argv.index("-ap") + 1] == "pw"
    assert argv[argv.index("-cid_str") + 1].startswith("t-1-")


def test_sipp_run_uses_the_repo_scenarios() -> None:
    argv = sipp_run("ivr_sample.xml", "t-1", 5123).argv()
    assert argv[argv.index("-sf") + 1] == str(SCENARIOS / "ivr_sample.xml")
    assert (SCENARIOS / "ivr_sample.xml").is_file()


def test_calls_in_progress_lists_answered_calls_without_a_hangup() -> None:
    hangup = "[14:12:30] NOTICE[132][C-1]: Ext. h:1 @ ivr: IVR call=1.0 test=a event=hangup"
    assert calls_in_progress(LOG) == {"1.0", "2.0"}
    assert calls_in_progress(LOG + "\n" + hangup) == {"2.0"}
    assert calls_in_progress("") == set()


def test_read_log_is_empty_before_asterisk_writes_it(tmp_path: Path) -> None:
    assert read_log(tmp_path / "missing.log") == ""
    log = tmp_path / "notices.log"
    log.write_text("line\n")
    assert read_log(log) == "line\n"


def test_new_test_id_is_a_uuid() -> None:
    test_id = new_test_id()
    assert str(uuid.UUID(test_id)) == test_id
    assert new_test_id() != new_test_id()


def test_file_recording_puts_the_file_safe_test_name_in_front(tmp_path: Path) -> None:
    (tmp_path / "1234.wav").write_bytes(b"RIFF")
    filed = file_recording("test_branch[2-keypad]", "1234", folder=tmp_path)
    assert filed == tmp_path / "test_branch_2-keypad_--1234.wav"
    assert sorted(path.name for path in tmp_path.iterdir()) == ["test_branch_2-keypad_--1234.wav"]
    assert recording_prefix("test_branch[2-keypad]") == "test_branch_2-keypad_"


def test_file_recording_does_nothing_without_a_recording(tmp_path: Path) -> None:
    assert file_recording("test_a", "1234", folder=tmp_path) is None
    assert file_recording("test_a", "1234", folder=None) is None


def test_rotate_recordings_keeps_the_newest_per_test(tmp_path: Path) -> None:
    for age, name in enumerate(["test_a--1", "test_a--2", "test_a--3", "test_a--4", "test_b--1"]):
        path = tmp_path / f"{name}.wav"
        path.write_bytes(b"RIFF")
        os.utime(path, (1000 + age, 1000 + age))

    removed = rotate_recordings("test_a", keep=3, folder=tmp_path)

    assert [path.name for path in removed] == ["test_a--1.wav"]
    left = sorted(path.name for path in tmp_path.iterdir())
    assert left == ["test_a--2.wav", "test_a--3.wav", "test_a--4.wav", "test_b--1.wav"]


def test_rotate_recordings_never_deletes_the_reference(tmp_path: Path) -> None:
    for age, name in enumerate(["test_a--reference", "test_a--1", "test_a--2"]):
        path = tmp_path / f"{name}.wav"
        path.write_bytes(b"RIFF")
        os.utime(path, (1000 + age, 1000 + age))

    removed = rotate_recordings("test_a", keep=1, folder=tmp_path)

    assert [path.name for path in removed] == ["test_a--1.wav"]
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        "test_a--2.wav",
        "test_a--reference.wav",
    ]
    assert newest_recordings("test_a", tmp_path) == [tmp_path / "test_a--2.wav"]
    assert reference_path("test_a", tmp_path) == tmp_path / "test_a--reference.wav"


def test_promote_references_copies_each_tests_newest_recording(tmp_path: Path) -> None:
    for age, name in enumerate(["test_a--1", "test_a--2", "test_b--1", "test_b--reference"]):
        path = tmp_path / f"{name}.wav"
        path.write_bytes(name.encode())
        os.utime(path, (1000 + age, 1000 + age))

    made = promote_references(tmp_path)

    assert sorted(path.name for path in made) == ["test_a--reference.wav", "test_b--reference.wav"]
    assert (tmp_path / "test_a--reference.wav").read_bytes() == b"test_a--2"
    assert (tmp_path / "test_b--reference.wav").read_bytes() == b"test_b--1"


def test_rotate_recordings_does_nothing_when_recording_is_off(tmp_path: Path) -> None:
    (tmp_path / "test_a--1.wav").write_bytes(b"RIFF")
    assert rotate_recordings("test_a", keep=3, folder=None) == []
    assert rotate_recordings("test_a", keep=0, folder=tmp_path) == []
    assert (tmp_path / "test_a--1.wav").exists()


@pytest.mark.parametrize(("code", "logged"), [(0, False), (1, True)])
def test_run_sipp_logs_the_command_line_only_when_the_call_fails(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, code: int, logged: bool
) -> None:
    done = subprocess.CompletedProcess([], code, stdout="", stderr="")
    monkeypatch.setattr(subprocess, "run", lambda *_, **__: done)
    run = sipp_run("ivr_sample.xml", "t-1", 5123, password="pw")
    assert run_sipp(run).returncode == code
    assert (run.command() in caplog.text) is logged
    assert "pw" not in run.command()
