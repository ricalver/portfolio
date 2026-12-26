"""A pytest plugin that writes the results for the site's ``/tests`` page.

Turn it on with ``--site-report=<file>``; ``pyproject.toml`` loads the plugin. The file has the
same shape as the Playwright results (``apps/web/lib/test-runs/model.ts``): each test, how it
ended and its code, and for tests that place calls, the SIP and IVR log pytest captured. The page
is public, so ``scripts/telephony-report.mjs`` hides addresses and secrets before CI uploads it.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import textwrap
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

PROJECT = "ivr"
"""What the page files these tests under, next to the browsers the other tests run in."""
TESTS_FOLDER = Path(__file__).resolve().parents[2]
"""The repo's ``tests`` folder, which file names are relative to."""
MAX_ERROR = 1500
"""How many characters of a failure's message to keep."""
SHOWN_MARKERS = ("sip", "slow")
"""The markers the page shows, as Playwright's tags."""


def page_id(file: str, title: str) -> str:
    """Returns the page's id for a test: the same in every run, made as for Playwright tests."""
    return hashlib.sha1(f"{file}||{title}".encode(), usedforsecurity=False).hexdigest()[:12]


def describe_item(item: pytest.Function) -> dict[str, Any]:
    """Returns what the page shows about a test, whatever its result."""
    file = item.path.resolve()
    if file.is_relative_to(TESTS_FOLDER):
        file = file.relative_to(TESTS_FOLDER)
    name = file.as_posix()
    return {
        "id": page_id(name, item.name),
        "file": name,
        "line": item.location[1] + 1 if item.location[1] is not None else 1,
        "describe": "",
        "title": item.name,
        "projects": [PROJECT],
        "tags": [f"@{marker}" for marker in SHOWN_MARKERS if item.get_closest_marker(marker)],
    }


class SiteReport:
    """Collects one run's results and writes them when the run ends."""

    def __init__(self, path: Path) -> None:
        """Writes to ``path``."""
        self.path = path
        self.started = datetime.now(UTC)
        self.tests: dict[str, dict[str, Any]] = {}
        self.code: dict[str, str] = {}
        self.results: dict[str, list[Any]] = {}
        self.logs: dict[str, str] = {}

    def pytest_collection_finish(self, session: pytest.Session) -> None:
        """Notes each selected test and its code, decorators and docstring included."""
        for item in session.items:
            if isinstance(item, pytest.Function):
                self.tests[item.nodeid] = describe_item(item)
                source = inspect.getsource(inspect.unwrap(item.function))
                self.code[item.nodeid] = textwrap.dedent(source).rstrip()

    def pytest_runtest_logreport(self, report: pytest.TestReport) -> None:
        """Adds one phase of a test, its setup, call or teardown, to its result."""
        status, duration, *error = self.results.get(report.nodeid, ["skipped", 0])
        duration += round(report.duration * 1000)
        if report.failed:
            status, error = "failed", [report.longreprtext[-MAX_ERROR:]]
        elif report.when == "call" and report.passed and status != "failed":
            status = "passed"
        self.results[report.nodeid] = [status, duration, *error]
        # Each phase's report repeats the sections of those before it, so the last one has all.
        log = "\n".join(text for name, text in report.sections if name.startswith("Captured log"))
        if log:
            self.logs[report.nodeid] = log

    def pytest_sessionfinish(self) -> None:
        """Writes the file. Tests that never ran, as after ``-x``, are left out."""
        done = {node: test for node, test in self.tests.items() if node in self.results}
        blocks = list(dict.fromkeys(self.code[node] for node in done))
        report = {
            "startedAt": self.started.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "durationMs": sum(self.results[node][1] for node in done),
            "projects": [PROJECT] if done else [],
            "tests": list(done.values()),
            "results": {test["id"]: {PROJECT: self.results[node]} for node, test in done.items()},
            "blocks": blocks,
            "codeOf": {test["id"]: blocks.index(self.code[node]) for node, test in done.items()},
            "logs": {
                test["id"]: self.logs[node]
                for node, test in done.items()
                if node in self.logs and "@sip" in test["tags"]
            },
        }
        self.path.write_text(json.dumps(report), encoding="utf-8")


def pytest_addoption(parser: pytest.Parser) -> None:
    """Adds ``--site-report``."""
    parser.addoption(
        "--site-report", type=Path, metavar="FILE", help="write results for the site's /tests page"
    )


def pytest_configure(config: pytest.Config) -> None:
    """Starts collecting when ``--site-report`` is given."""
    if path := config.getoption("--site-report"):
        config.pluginmanager.register(SiteReport(path.resolve()), "site-report-writer")
