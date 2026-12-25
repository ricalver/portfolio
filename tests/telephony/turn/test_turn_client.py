"""Unit tests for the TURN test client's credentials; no relay needed."""

from __future__ import annotations

import base64

from telephony_harness.turn_client import turn_credentials

SECRET = "x" * 32


def test_credentials_match_the_sites() -> None:
    """The same vector as ``apps/web/lib/voice/turn.test.ts``, so both make the same password."""
    noon = 1797854400  # 2026-12-21 12:00:00 UTC
    credentials = turn_credentials(
        SECRET, lifetime=300, visitor="0123456789abcdef0123456789abcdef", now=noon
    )
    assert credentials.username == "1797854700:0123456789abcdef0123456789abcdef"
    assert credentials.password == "DLx5kHEbUdgngmg4r/paMe/ttSY="


def test_each_test_gets_its_own_user() -> None:
    """A new visitor each time, so one test's allocations never count against another's quota."""
    first, second = turn_credentials(SECRET), turn_credentials(SECRET)
    assert first.username != second.username
    assert len(base64.b64decode(first.password)) == 20
