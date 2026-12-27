"""The Asterisk Gateway Interface: the lines an AGI script and Asterisk exchange."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Iterable
from typing import TextIO

INTERRUPTED = "interrupted"
"""A word Asterisk is asked to repeat, to know that the command before it has ended."""

_RESULT = re.compile(r"^200 result=(-?\d+)")


class Hangup(Exception):
    """The caller hung up."""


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
    """Quotes a value for an AGI command, on one line: a line break would end the command."""
    value = " ".join(value.splitlines())
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


class Agi:
    """Sends AGI commands and reads their results while other tasks run."""

    def __init__(self, replies: asyncio.StreamReader, out: TextIO) -> None:
        """Reads Asterisk's replies from ``replies`` and writes commands to ``out``."""
        self._replies = replies
        self._out = out

    def send(self, command: str) -> None:
        """Sends ``command`` without waiting for its reply."""
        self._out.write(command + "\n")
        self._out.flush()

    async def result(self) -> int:
        """Returns the number in Asterisk's next reply.

        Raises:
            Hangup: the call is over.
        """
        reply = _RESULT.match((await self._replies.readline()).decode())
        if reply is None or int(reply[1]) < 0:
            raise Hangup
        return int(reply[1])

    async def key(self, command: str) -> str:
        """Runs a command that a key can end; returns the key, or an empty string if none."""
        self.send(command)
        code = await self.result()
        return chr(code) if code else ""

    async def interrupt(self) -> None:
        """Ends the running command, whose result no one waits for any more.

        Any new command does that. An interrupted ``WAIT FOR DIGIT`` still sends its result and
        ``STREAM FILE`` doesn't, so this reads on until the new command's own reply.

        Raises:
            Hangup: the call is over.
        """
        self.send(f"GET FULL VARIABLE {agi_quote(INTERRUPTED)}")
        while f"({INTERRUPTED})" not in (reply := (await self._replies.readline()).decode()):
            result = _RESULT.match(reply)
            if result is None or int(result[1]) < 0:
                raise Hangup
