"""Unit tests for `sip_helpers.SippRun`, the SIPp command line builder."""

from pathlib import Path

import pytest

from telephony_harness.sip_helpers import SippRun


def test_argv_puts_target_last() -> None:
    run = SippRun(scenario=Path("scenarios/options.xml"), target="asterisk:5060")
    argv = run.argv()
    assert argv[0] == "sipp"
    assert argv[-1] == "asterisk:5060"
    assert argv[argv.index("-m") + 1] == "1"


def test_rejects_zero_calls() -> None:
    with pytest.raises(ValueError, match="at least 1"):
        SippRun(scenario=Path("x.xml"), target="asterisk", calls=0).argv()
