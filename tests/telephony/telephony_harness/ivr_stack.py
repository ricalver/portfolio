"""Drives the IVR stack for the SIP tests, from inside the Asterisk image's test stage.

The test container (``ivr-tests`` in ``compose.test.yaml``) shares the ``sip-test`` network with
the running Asterisk. It runs SIPp directly and reads the IVR's "IVR ..." notices from the log file
that Asterisk writes to a shared volume (``IVR_NOTICE_LOG``). Tests that use it are marked ``sip``
and need the stack running (``pnpm ivr:up``, then ``pnpm ivr:test:sip``).

No address is fixed: SIPp reaches Asterisk by its compose service name, through Docker's DNS,
and finds its own address on the private network.
"""

from __future__ import annotations

import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

from telephony_harness.config import SIP_PORT, TESTS
from telephony_harness.sip_helpers import SippRun

_log = logging.getLogger(__name__)

SCENARIOS = Path(__file__).resolve().parents[1] / "sip" / "scenarios"
"""The SIPp scenario files, ``tests/telephony/sip/scenarios``."""
ASTERISK = f"{os.environ.get('SIP_TEST_HOST', 'asterisk-sipp')}:{SIP_PORT}"
"""Asterisk's SIP over UDP address for SIPp: its name on the test stack's ``sip-test`` network.

Asterisk listens for UDP SIP only there and on loopback, never on the private network, which
the TURN relay can reach (ADR 0031). ``compose.test.yaml`` gives both the name.
"""
TESTER_USER = "tester"
"""The SIPp test endpoint in ``pjsip.conf``."""
TESTER_PASSWORD = os.environ.get("SIP_TESTER_PASSWORD", "tester-test-password")
"""The test endpoint's password; ``compose.test.yaml`` passes the same value to Asterisk."""
NOTICE_LOG = Path(os.environ.get("IVR_NOTICE_LOG", "/var/log/ivr/notices.log"))
"""Where Asterisk writes the IVR's notices; ``compose.test.yaml`` shares it with the tests."""
CAPTURE = Path(os.environ.get("IVR_CAPTURE", "/captures/dtmf.pcap"))
"""tcpdump's capture of SIP and telephone events on Asterisk's interfaces (``ivr-capture``)."""

RECORDINGS = Path(os.environ["IVR_RECORDINGS"]) if os.environ.get("IVR_RECORDINGS") else None
"""Where Asterisk records test calls (``compose.test.yaml``), or None when recording is off."""
RECORDINGS_KEEP = int(os.environ.get("IVR_RECORDINGS_KEEP", "3"))
"""How many recordings to keep per test; older ones are deleted after each call."""

REFERENCE = "reference"
"""The name that marks a test's verified reference recording: ``<test>--reference.wav``."""

_SIPP = TESTS["sipp"]
_ANSWERED = re.compile(r"answered c=IN IP4 (?P<host>[0-9.]+) m=audio (?P<port>[0-9]+)")
_NOTICE = re.compile(r"NOTICE\[[^\]]*\].*?: IVR (?P<fields>.+)$")


def recording_prefix(test_name: str) -> str:
    """Returns ``test_name`` as Asterisk keeps it in a file name: letters, digits, _ and -."""
    return re.sub(r"[^A-Za-z0-9_-]", "_", test_name)


def new_test_id() -> str:
    """Returns a unique id for one test call: a UUID, which the IVR logs as ``test=``.

    Asterisk names the call's recording ``<test id>.wav``; `file_recording` then puts the
    test's name in front, so the recordings of one test sort together.
    """
    return str(uuid.uuid4())


def recording_path(test_name: str, test_id: str, folder: Path) -> Path:
    """Returns where the recording of call ``test_id`` of ``test_name`` is kept in ``folder``."""
    return folder / f"{recording_prefix(test_name)}--{test_id}.wav"


def file_recording(test_name: str, test_id: str, folder: Path | None = RECORDINGS) -> Path | None:
    """Renames call ``test_id``'s recording to `recording_path`; returns it, or None if none.

    Asterisk names the file by the test id alone. Renaming it while Asterisk still has it open
    is safe: it keeps writing to the same file.
    """
    if folder is None:
        return None
    recorded = folder / f"{test_id}.wav"
    if not recorded.exists():
        return None
    return recorded.rename(recording_path(test_name, test_id, folder))


def rotate_recordings(
    test_name: str, keep: int = RECORDINGS_KEEP, folder: Path | None = RECORDINGS
) -> list[Path]:
    """Deletes all but the newest ``keep`` recordings of ``test_name``; returns what it deleted.

    Each call of a test makes one recording, named after its test id. The test's reference
    recording is never deleted. Nothing happens when recording is off (``folder`` is None) or
    ``keep`` is below 1.
    """
    if folder is None or keep < 1:
        return []
    recordings = newest_recordings(test_name, folder)
    for old in recordings[keep:]:
        old.unlink(missing_ok=True)
    return recordings[keep:]


def reference_path(test_name: str, folder: Path) -> Path:
    """Returns where the verified reference recording of ``test_name`` lives in ``folder``."""
    return folder / f"{recording_prefix(test_name)}--{REFERENCE}.wav"


def newest_recordings(test_name: str, folder: Path) -> list[Path]:
    """Returns the recordings of ``test_name`` in ``folder``, newest first, minus the reference."""
    reference = reference_path(test_name, folder)
    return sorted(
        (
            path
            for path in folder.glob(f"{recording_prefix(test_name)}--*.wav")
            if path != reference
        ),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )


def recorded_tests(folder: Path) -> list[str]:
    """Returns the names of the tests that have recordings or a reference in ``folder``."""
    return sorted({path.name.split("--", 1)[0] for path in folder.glob("*--*.wav")})


def promote_references(folder: Path) -> list[Path]:
    """Makes each test's newest recording in ``folder`` its reference; returns the references.

    Run it (``pnpm ivr:references``) only after listening to the newest recordings: a
    reference is what every later recording of that test is compared with.
    """
    made = []
    for test_name in recorded_tests(folder):
        recordings = newest_recordings(test_name, folder)
        if recordings:
            made.append(Path(shutil.copy2(recordings[0], reference_path(test_name, folder))))
    return made


def sipp_run(
    scenario: str,
    test_id: str,
    port: int,
    password: str = TESTER_PASSWORD,
    caller: str = TESTER_USER,
    extra: tuple[str, ...] = (),
    hold: int = 0,
    timeout: int = _SIPP.getint("timeout"),
) -> SippRun:
    """Builds the SIPp call for ``scenario``, tagged with ``test_id`` in an X-Test-Id header.

    Each run uses its own local ``port`` and a Call-ID with ``test_id`` in it, so a late
    request from one call can never be matched to the next call's dialog. Scenarios that take
    a ``caller`` key put it in the From header. ``extra`` adds SIPp options, such as more
    ``-key`` values for the scenario. ``hold`` is how many seconds a bare ``<pause/>`` in the
    scenario lasts, and ``timeout`` how many until SIPp gives up on the call.
    """
    return SippRun(
        scenario=SCENARIOS / scenario,
        target=ASTERISK,
        extra=(
            "-s", "ivr",
            "-au", TESTER_USER,
            "-ap", password,
            "-key", "test_id", test_id,
            "-key", "caller", caller,
            "-cid_str", f"{test_id}-%u@%s",
            "-p", str(port),
            "-d", str(hold * 1000),
            "-timeout", f"{timeout}s",
            "-timeout_error",
            "-nostdin",
            *extra,
        ),
        messages=Path(tempfile.gettempdir()) / f"{test_id}-sip.log",
    )  # fmt: skip


def run_sipp(run: SippRun, cwd: Path = Path("/tmp")) -> subprocess.CompletedProcess[str]:
    """Runs SIPp; it writes its error trace into ``cwd``, since the repo is mounted read-only."""
    result = subprocess.run(
        run.argv(),
        cwd=cwd,
        capture_output=True,
        text=True,
        timeout=_SIPP.getfloat("kill_after"),
        check=False,
    )
    log_failure(run, result.returncode)
    log_messages(run)
    return result


def log_failure(run: SippRun, code: int) -> None:
    """Logs the command line of a call that failed, so it can be run again by hand.

    pytest shows it with the failed test.
    """
    if code != 0:
        _log.warning("SIPp exited with %s: %s", code, run.command())


def log_messages(run: SippRun) -> None:
    """Logs the SIP messages of a call that ended, and deletes SIPp's file of them.

    The site's ``/tests`` page shows them with the test (`telephony_harness.site_report`).
    """
    if run.messages is None or not run.messages.exists():
        return
    _log.info("SIP messages, as SIPp sent and got them:\n%s", run.messages.read_text().strip())
    run.messages.unlink()


def start_sipp(run: SippRun, cwd: Path = Path("/tmp")) -> subprocess.Popen[str]:
    """Starts SIPp without waiting for it, for tests that act while the call is up."""
    return subprocess.Popen(
        run.argv(), cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )


def finish_sipp(run: SippRun, sipp: subprocess.Popen[str], wait: float) -> str:
    """Waits up to ``wait`` seconds for a started SIPp to end; returns its output."""
    output, _ = sipp.communicate(timeout=wait)
    log_failure(run, sipp.returncode)
    log_messages(run)
    return output


def wait_for_answer(
    log: Path, run: SippRun, sipp: subprocess.Popen[str], wait: float = 20
) -> tuple[str, int]:
    """Returns where the IVR wants its RTP, once SIPp has logged the answer."""
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline and sipp.poll() is None:
        match = _ANSWERED.search(log.read_text()) if log.exists() else None
        if match:
            return match["host"], int(match["port"])
        time.sleep(0.2)
    sipp.kill()
    output, _ = sipp.communicate()
    log_failure(run, sipp.returncode)
    raise AssertionError(f"SIPp logged no answer (exit {sipp.returncode}):\n{output}")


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


def notice_lines(log: str, test_id: str) -> list[str]:
    """Returns the lines of Asterisk's log about call ``test_id``, as Asterisk wrote them."""
    return [line for line in log.splitlines() if f"test={test_id}" in line]


def parse_ivr_events(log: str, test_id: str, app: str | None = None) -> list[dict[str, str]]:
    """Returns the notices for ``test_id`` from Asterisk's log, oldest first.

    The IVR's own notices by default; with ``app``, such as ``dtmf-echo``, that app's, which
    carry ``app=<name>`` and the same test id.
    """
    return [
        fields
        for fields in parse_notices(log)
        if fields.get("test") == test_id and fields.get("app") == app
    ]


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


def ivr_events(
    test_id: str, until: str = "hangup", wait: float = 15, app: str | None = None
) -> list[dict[str, str]]:
    """Reads the notices for ``test_id``, waiting up to ``wait`` seconds for ``until``.

    The IVR's own notices by default; pass ``app="dtmf-echo"`` for the echo app's.
    """
    deadline = time.monotonic() + wait
    while True:
        log = read_log()
        events = parse_ivr_events(log, test_id, app)
        if any(event.get("event") == until for event in events) or time.monotonic() > deadline:
            _log.info("Asterisk's log of the call:\n%s", "\n".join(notice_lines(log, test_id)))
            return events
        time.sleep(0.5)


def wait_until_idle(wait: float = 30) -> None:
    """Waits until every call the IVR answered has hung up, so tests' calls can't overlap."""
    deadline = time.monotonic() + wait
    while calls_in_progress(read_log()):
        if time.monotonic() > deadline:
            raise TimeoutError("the IVR still has calls up")
        time.sleep(0.5)
