"""Unit tests for the IVR stack helpers in `ivr_stack`; no stack needed."""

from __future__ import annotations

from pathlib import Path

from sip_harness.ivr_stack import (
    ASTERISK,
    SCENARIOS,
    calls_in_progress,
    parse_ivr_events,
    read_log,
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
