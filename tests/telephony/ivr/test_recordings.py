"""Compares each test call's newest recording with that test's verified reference recording.

Every SIP test call is recorded (``IVR_RECORDINGS``). Each test also has a reference,
``<test>--reference.wav``: a recording the owner listened to and kept (``pnpm
ivr:references``), committed and never rotated away. This module runs after the calls (pytest
takes the files in name order) and checks that each test's newest recording still sounds like
its reference: about as long, as loud, and with a closely correlated spectrum
(`telephony_harness.audio`). A missing prompt, Piper failing over to the beep, or silence fails it.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from telephony_harness.audio import compare, fingerprint_file
from telephony_harness.config import TESTS
from telephony_harness.ivr_stack import RECORDINGS as RECORDING_FOLDER
from telephony_harness.ivr_stack import REFERENCE, newest_recordings, reference_path

pytestmark = pytest.mark.sip

RECORDINGS = RECORDING_FOLDER or Path(__file__).resolve().parents[1] / "recordings"
"""``IVR_RECORDINGS``, or else ``tests/telephony/recordings`` in the checkout: where the references
are committed and the calls are recorded."""
_LIMITS = TESTS["recordings"]
MAX_DURATION = _LIMITS.getfloat("max_duration")
"""Seconds a recording's length may differ from its reference's, as prompts start early or late."""
MAX_LEVEL = _LIMITS.getfloat("max_level")
"""Decibels the loudness may differ."""
CORRELATION = (_LIMITS.getfloat("min_correlation"), _LIMITS.getfloat("max_correlation"))
"""The range the spectra's correlation must fall in. To be tuned once there are runs to review."""


def referenced_tests(folder: Path = RECORDINGS) -> list[str]:
    """Returns the tests that have a reference recording in ``folder``."""
    return sorted(path.name.split("--", 1)[0] for path in folder.glob(f"*--{REFERENCE}.wav"))


def test_the_references_are_there() -> None:
    assert referenced_tests(), f"no {REFERENCE} recordings in {RECORDINGS}"


@pytest.mark.parametrize("test_name", referenced_tests())
def test_the_newest_recording_sounds_like_the_reference(test_name: str) -> None:
    recordings = newest_recordings(test_name, RECORDINGS)
    assert recordings, f"no new recording of {test_name}: run the SIP calls first"
    newest = recordings[0]
    difference = compare(
        fingerprint_file(newest), fingerprint_file(reference_path(test_name, RECORDINGS))
    )
    report = f"{newest.name} against the reference: {difference}"
    assert difference.duration <= MAX_DURATION, report
    assert difference.level <= MAX_LEVEL, report
    assert CORRELATION[0] <= difference.correlation <= CORRELATION[1], report
