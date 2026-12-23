"""The Asterisk Gateway Interface: the lines an AGI script and Asterisk exchange."""

from __future__ import annotations

from collections.abc import Iterable
from typing import TextIO


def read_agi_env(stream: Iterable[str]) -> dict[str, str]:
    """Reads the ``agi_*`` lines Asterisk sends before the first command."""
    env: dict[str, str] = {}
    for line in stream:
        line = line.strip()
        if not line:
            break
        key, _, value = line.partition(":")
        env[key.strip()] = value.strip()
    return env


def agi_command(command: str, out: TextIO, inp: TextIO) -> str:
    """Sends one AGI command and returns Asterisk's reply line."""
    out.write(command + "\n")
    out.flush()
    return inp.readline().strip()


def agi_quote(value: str) -> str:
    """Quotes a value for an AGI command."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
