"""Unit tests for `site_report`, which writes the results the site's ``/tests`` page shows."""

import json
from pathlib import Path
from typing import Any

import pytest

pytest_plugins = ["pytester"]

SUITE = '''
import logging

import pytest

log = logging.getLogger("telephony_harness.ivr_stack")


@pytest.mark.sip
def test_a_call() -> None:
    """Places a call."""
    log.info("INVITE sip:ivr@asterisk SIP/2.0")


@pytest.mark.parametrize("digit", ["1", "2"])
def test_digits(digit: str) -> None:
    log.info("not a call")


@pytest.fixture
def broken():
    yield
    raise RuntimeError("teardown broke")


def test_fails() -> None:
    assert 1 + 1 == 3


def test_breaks_after(broken: None) -> None:
    pass


@pytest.mark.skip(reason="not today")
def test_skipped() -> None:
    pass
'''


@pytest.fixture
def report(pytester: pytest.Pytester) -> dict[str, Any]:
    """Returns the file the plugin writes for ``SUITE``."""
    pytester.makepyfile(test_suite=SUITE)
    pytester.makeini("[pytest]\nmarkers = sip\nlog_level = INFO")
    pytester.runpytest_subprocess(
        "-p", "telephony_harness.site_report", "--site-report=out.json", "-p", "no:cacheprovider"
    )
    return json.loads(Path(pytester.path / "out.json").read_text())


def by_title(report: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Returns the report's tests by title."""
    return {test["title"]: test for test in report["tests"]}


def test_reports_how_each_test_ended(report: dict[str, Any]) -> None:
    ended = {
        title: report["results"][test["id"]]["ivr"][0] for title, test in by_title(report).items()
    }
    assert ended == {
        "test_a_call": "passed",
        "test_digits[1]": "passed",
        "test_digits[2]": "passed",
        "test_fails": "failed",
        "test_breaks_after": "failed",
        "test_skipped": "skipped",
    }


def test_says_why_a_test_failed_in_its_teardown_too(report: dict[str, Any]) -> None:
    tests = by_title(report)
    assert "1 + 1" in report["results"][tests["test_fails"]["id"]]["ivr"][2]
    assert "teardown broke" in report["results"][tests["test_breaks_after"]["id"]]["ivr"][2]


def test_holds_each_tests_code_once_with_its_decorators(report: dict[str, Any]) -> None:
    tests = by_title(report)
    code = {title: report["codeOf"][test["id"]] for title, test in tests.items()}
    assert code["test_digits[1]"] == code["test_digits[2]"]
    assert len(report["blocks"]) == 5
    assert report["blocks"][code["test_a_call"]].startswith("@pytest.mark.sip\ndef test_a_call")


def test_keeps_the_log_of_test_calls_only(report: dict[str, Any]) -> None:
    call = by_title(report)["test_a_call"]
    assert call["tags"] == ["@sip"]
    assert list(report["logs"]) == [call["id"]]
    assert "INVITE sip:ivr@asterisk" in report["logs"][call["id"]]
