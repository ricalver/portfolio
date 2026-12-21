"""Drives the IVR stack for the SIP tests, from inside the Asterisk image's test stage.

The test container (``ivr-tests`` in ``compose.test.yaml``) sits on the private network next
to the running Asterisk. It runs SIPp directly and reads the IVR's "IVR ..." notices from the
log file that Asterisk writes to a shared volume (``IVR_NOTICE_LOG``). Tests that use it are
marked ``sip`` and need the stack running (``pnpm ivr:up``, then ``pnpm ivr:test:sip``).

No address is fixed: SIPp reaches Asterisk by its compose service name, through Docker's DNS,
and finds its own address on the private network.
"""

from __future__ import annotations

import os
import re
import subprocess
import time
import uuid
from pathlib import Path

from sip_harness.sip_helpers import SippRun

SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"
"""The SIPp scenario files, ``tests/sip/scenarios``."""
ASTERISK = "asterisk:5060"
"""Asterisk's SIP over UDP address: its compose service name and port."""
TESTER_USER = "tester"
"""The SIPp test endpoint in ``pjsip.conf``."""
TESTER_PASSWORD = os.environ.get("SIP_TESTER_PASSWORD", "tester-test-password")
"""The test endpoint's password; ``compose.test.yaml`` passes the same value to Asterisk."""
NOTICE_LOG = Path(os.environ.get("IVR_NOTICE_LOG", "/var/log/ivr/notices.log"))
"""Where Asterisk writes the IVR's notices; ``compose.test.yaml`` shares it with the tests."""

RECORDINGS = Path(os.environ["IVR_RECORDINGS"]) if os.environ.get("IVR_RECORDINGS") else None
"""Where Asterisk records test calls (``compose.test.yaml``), or None when recording is off."""
RECORDINGS_KEEP = int(os.environ.get("IVR_RECORDINGS_KEEP", "3"))
"""How many recordings to keep per test; older ones are deleted after each call."""

_NOTICE = re.compile(r"NOTICE\[[^\]]*\].*?: IVR (?P<fields>.+)$")


def recording_prefix(test_name: str) -> str:
    """Returns ``test_name`` as Asterisk keeps it in a file name: letters, digits, _ and -."""
    return re.sub(r"[^A-Za-z0-9_-]", "_", test_name)


def new_test_id(test_name: str) -> str:
    """Returns a unique id for one call of ``test_name``; it also names the call's recording."""
    return f"{recording_prefix(test_name)}--{uuid.uuid4().hex[:8]}"


def rotate_recordings(
    test_name: str, keep: int = RECORDINGS_KEEP, folder: Path | None = RECORDINGS
) -> list[Path]:
    """Deletes all but the newest ``keep`` calls' recordings of ``test_name``; returns them.

    Each call of a test is recorded under its test id: ``<id>.wav`` from the IVR, plus
    ``<id>.dtmf-echo.wav`` when the call reached the DTMF echo app. Nothing happens when
    recording is off (``folder`` is None) or ``keep`` is below 1.
    """
    if folder is None or keep < 1:
        return []
    calls: dict[str, list[Path]] = {}
    for path in folder.glob(f"{recording_prefix(test_name)}--*.wav"):
        calls.setdefault(path.name.split(".", 1)[0], []).append(path)
    newest_first = sorted(
        calls.values(), key=lambda paths: max(path.stat().st_mtime for path in paths), reverse=True
    )
    deleted = [path for paths in newest_first[keep:] for path in paths]
    for old in deleted:
        old.unlink(missing_ok=True)
    return deleted


def sipp_run(scenario: str, test_id: str, port: int, password: str = TESTER_PASSWORD) -> SippRun:
    """Builds the SIPp call for ``scenario``, tagged with ``test_id`` in an X-Test-Id header.

    Each run uses its own local ``port`` and a Call-ID with ``test_id`` in it, so a late
    request from one call can never be matched to the next call's dialog.
    """
    return SippRun(
        scenario=SCENARIOS / scenario,
        target=ASTERISK,
        extra=(
            "-s", "ivr",
            "-au", TESTER_USER,
            "-ap", password,
            "-key", "test_id", test_id,
            "-cid_str", f"{test_id}-%u@%s",
            "-p", str(port),
            "-timeout", "120s",
            "-timeout_error",
            "-nostdin",
        ),
    )  # fmt: skip


def run_sipp(run: SippRun, cwd: Path = Path("/tmp")) -> subprocess.CompletedProcess[str]:
    """Runs SIPp; it writes its error trace into ``cwd``, since the repo is mounted read-only."""
    return subprocess.run(
        run.argv(), cwd=cwd, capture_output=True, text=True, timeout=180, check=False
    )


def read_log(path: Path = NOTICE_LOG) -> str:
    """Returns the IVR's notice log, or an empty string before Asterisk has written it."""
    try:
        return path.read_text(errors="replace")
    except FileNotFoundError:
        return ""


def parse_notices(log: str) -> list[dict[str, str]]:
    """Returns every IVR notice in ``log`` as its ``key=value`` fields, oldest first."""
    notices = []
    for line in log.splitlines():
        match = _NOTICE.search(line)
        if match:
            notices.append(
                dict(part.split("=", 1) for part in match["fields"].split() if "=" in part)
            )
    return notices


def parse_ivr_events(log: str, test_id: str) -> list[dict[str, str]]:
    """Returns the IVR's notices for ``test_id`` from Asterisk's log, oldest first."""
    return [fields for fields in parse_notices(log) if fields.get("test") == test_id]


def calls_in_progress(log: str) -> set[str]:
    """Returns the calls in ``log`` that the IVR answered but hasn't logged a hangup for."""
    answered: set[str] = set()
    for fields in parse_notices(log):
        call = fields.get("call", "")
        if fields.get("event") == "answer":
            answered.add(call)
        elif fields.get("event") == "hangup":
            answered.discard(call)
    return answered


def ivr_events(test_id: str, until: str = "hangup", wait: float = 15) -> list[dict[str, str]]:
    """Reads the IVR's notices for ``test_id``, waiting up to ``wait`` seconds for ``until``."""
    deadline = time.monotonic() + wait
    while True:
        events = parse_ivr_events(read_log(), test_id)
        if any(event.get("event") == until for event in events) or time.monotonic() > deadline:
            return events
        time.sleep(0.5)


def wait_until_idle(wait: float = 30) -> None:
    """Waits until every call the IVR answered has hung up, so tests' calls can't overlap."""
    deadline = time.monotonic() + wait
    while calls_in_progress(read_log()):
        if time.monotonic() > deadline:
            raise TimeoutError("the IVR still has calls up")
        time.sleep(0.5)
