"""Compares each test call's newest recording with the ones kept from earlier runs.

Every SIP test call is recorded (``IVR_RECORDINGS``) and the newest few per test are kept
(``IVR_RECORDINGS_KEEP``). This module runs after the calls (pytest takes the files in name
order) and checks, for each test, that its newest recording still sounds like the earlier
ones: about as long, as loud, and with the same spectrum (`sip_harness.audio`). A prompt that
went missing, Piper failing over to the beep, or silence would each show up here.

A recording with nothing to compare against yet, such as on a first run or in CI, is skipped
and says so.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from sip_harness.audio import compare, fingerprint_file
from sip_harness.ivr_stack import RECORDINGS

pytestmark = pytest.mark.sip

MAX_DURATION = 3.0
"""Seconds a recording's length may move: prompts start a little earlier or later."""
MAX_LEVEL = 6.0
"""Decibels the loudness may move."""
MIN_CORRELATION = 0.9
"""How alike the spectra must stay; speech against a beep or silence is far below this."""


def recording_kinds(folder: Path | None = RECORDINGS) -> list[str]:
    """Returns each test's recording kinds kept so far, such as ``test_x--*.wav``."""
    if folder is None or not folder.is_dir():
        return []
    kinds = set()
    for path in folder.glob("*--*.wav"):
        test, _, rest = path.name.partition("--")
        kinds.add(f"{test}--*.{rest.split('.', 1)[1]}")
    return sorted(kinds)


def newest_first(folder: Path, pattern: str) -> list[Path]:
    """Returns the recordings matching ``pattern``, newest first."""
    return sorted(folder.glob(pattern), key=lambda path: path.stat().st_mtime, reverse=True)


@pytest.mark.parametrize("pattern", recording_kinds())
def test_the_newest_recording_sounds_like_the_earlier_ones(pattern: str) -> None:
    assert RECORDINGS is not None
    # glob's * would also match the echo app's recordings for a plain .wav pattern.
    recordings = [
        path
        for path in newest_first(RECORDINGS, pattern)
        if path.name.count(".") == pattern.count(".")
    ]
    if len(recordings) < 2:
        pytest.skip(f"only one recording of {pattern}; run the SIP tests again to compare")
    newest, *earlier = recordings
    new = fingerprint_file(newest)
    for older in earlier:
        difference = compare(new, fingerprint_file(older))
        report = f"{newest.name} against {older.name}: {difference}"
        assert difference.duration <= MAX_DURATION, report
        assert difference.level <= MAX_LEVEL, report
        assert difference.correlation >= MIN_CORRELATION, report
