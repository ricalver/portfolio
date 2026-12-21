"""Drives the compose IVR stack for the SIP tests.

It runs SIPp next to Asterisk on the private network and reads the IVR's "IVR ..." log notices.
Tests that use it are marked ``sip`` and need the stack running (``pnpm ivr:up``).

``docker compose`` reads its files from ``COMPOSE_FILE``. When that is unset, the helpers use
``compose.yaml`` with ``compose.test.yaml``, which holds the test passwords and the SIPp service.
Set it to add another file, such as a local override; see ``tests/sip/README.md``.

No address is fixed: SIPp reaches Asterisk by its compose service name, through Docker's DNS,
and finds its own address on the private network.
"""

from __future__ import annotations

import os
import re
import subprocess
import time
from pathlib import Path

from sip_harness.sip_helpers import SippRun

REPO_ROOT = Path(__file__).resolve().parents[3]
"""The repo root, where ``docker compose`` runs."""
ASTERISK = "asterisk:5060"
"""Asterisk's SIP over UDP address: its compose service name and port."""
TESTER_USER = "tester"
TESTER_PASSWORD = os.environ.get("SIP_TESTER_PASSWORD", "tester-test-password")
"""The SIPp test endpoint's password; ``compose.test.yaml`` sets the same default."""

_NOTICE = re.compile(r"NOTICE\[[^\]]*\].*?: IVR (?P<fields>.+)$")


def compose_env() -> dict[str, str]:
    """Uses the test compose files unless COMPOSE_FILE already names others."""
    env = dict(os.environ)
    env.setdefault("COMPOSE_FILE", os.pathsep.join(["compose.yaml", "compose.test.yaml"]))
    return env


def compose(*args: str, timeout: float = 120) -> subprocess.CompletedProcess[str]:
    """Runs ``docker compose`` from the repo root with the test files."""
    return subprocess.run(
        ["docker", "compose", *args],
        cwd=REPO_ROOT,
        env=compose_env(),
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def sipp_run(scenario: str, test_id: str, port: int, password: str = TESTER_PASSWORD) -> SippRun:
    """Builds the SIPp call for ``scenario``, tagged with ``test_id`` in an X-Test-Id header.

    Each run uses its own local ``port`` and a Call-ID with ``test_id`` in it. SIPp in a
    container always has pid 1, so its default Call-ID would repeat across runs and Asterisk
    would match a new call's requests to an old dialog.
    """
    return SippRun(
        scenario=Path("/scenarios") / scenario,
        target=ASTERISK,
        extra=(
            "-s", "ivr",
            "-au", TESTER_USER,
            "-ap", password,
            "-key", "test_id", test_id,
            "-cid_str", f"{test_id}-%u@%s",
            "-p", str(port),
            "-timeout", "90s",
            "-timeout_error",
            "-nostdin",
        ),
    )  # fmt: skip


def run_sipp(run: SippRun) -> subprocess.CompletedProcess[str]:
    """Runs SIPp in its container. ``argv()[0]`` is ``sipp``, the container's entry point."""
    return compose("run", "--rm", "sipp", *run.argv()[1:], timeout=150)


def parse_ivr_events(log: str, test_id: str) -> list[dict[str, str]]:
    """Returns the IVR's notices for ``test_id`` from Asterisk's log, oldest first."""
    events = []
    for line in log.splitlines():
        match = _NOTICE.search(line)
        if not match:
            continue
        fields = dict(part.split("=", 1) for part in match["fields"].split() if "=" in part)
        if fields.get("test") == test_id:
            events.append(fields)
    return events


def ivr_events(test_id: str, until: str = "hangup", wait: float = 15) -> list[dict[str, str]]:
    """Reads the IVR's notices for ``test_id``, waiting up to ``wait`` seconds for ``until``."""
    deadline = time.monotonic() + wait
    while True:
        log = compose("logs", "--no-log-prefix", "asterisk").stdout
        events = parse_ivr_events(log, test_id)
        if any(event.get("event") == until for event in events) or time.monotonic() > deadline:
            return events
        time.sleep(0.5)


def wait_until_idle(wait: float = 30) -> None:
    """Waits for Asterisk to have no calls, so one test's call can't overlap the next."""
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        out = compose("exec", "-T", "asterisk", "asterisk", "-rx", "core show channels count")
        if re.search(r"^0 active calls", out.stdout, re.MULTILINE):
            return
        time.sleep(0.5)
    raise TimeoutError("Asterisk still has calls up")
