"""Helpers shared by the SIPp scenario tests: builds a SIPp command line."""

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
    messages: Path | None = None
    """Where SIPp writes every SIP message it sends and gets, when set."""

    def argv(self) -> list[str]:
        """Returns the SIPp command line as a list, starting with ``sipp``."""
        if self.calls < 1:
            raise ValueError("calls must be at least 1")
        return [
            "sipp",
            "-sf",
            str(self.scenario),
            "-m",
            str(self.calls),
            "-trace_err",
            *(["-trace_msg", "-message_file", str(self.messages)] if self.messages else []),
            *self.extra,
            self.target,
        ]

    def command(self) -> str:
        """Returns the SIPp command line as one shell-quoted string, for logs.

        The password (``-ap``) is masked, since CI logs are public.
        """
        argv = self.argv()
        if "-ap" in argv:
            argv[argv.index("-ap") + 1] = "***"
        return shlex.join(argv)
