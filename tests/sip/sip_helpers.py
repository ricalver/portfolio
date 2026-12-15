"""Helpers shared by the SIPp scenario tests.

M0 ships only the scaffold. Real scenarios (REGISTER, OPTIONS, INVITE per IVR branch,
bad auth, CANCEL, BYE) arrive in milestone M2.
"""

from __future__ import annotations

import shlex
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class SippRun:
    """One SIPp invocation against the IVR."""

    scenario: Path
    target: str
    calls: int = 1
    extra: tuple[str, ...] = field(default_factory=tuple)

    def argv(self) -> list[str]:
        if self.calls < 1:
            raise ValueError("calls must be at least 1")
        return [
            "sipp",
            "-sf",
            str(self.scenario),
            "-m",
            str(self.calls),
            "-trace_err",
            *self.extra,
            self.target,
        ]

    def command(self) -> str:
        return shlex.join(self.argv())
