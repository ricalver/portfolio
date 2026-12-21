"""Unit tests for the IVR stack helpers in `ivr_stack`; no stack needed."""

from __future__ import annotations

from sip_harness.ivr_stack import ASTERISK, parse_ivr_events, sipp_run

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
