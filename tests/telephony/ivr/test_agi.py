"""Unit tests for the lines exchanged with Asterisk."""

from __future__ import annotations

import io

import pytest

from ivr_agi import agi


def test_read_agi_env_stops_at_the_blank_line() -> None:
    stream = io.StringIO("agi_request: tts.py\nagi_arg_1: menu\n\nSHOULD NOT BE READ\n")
    assert agi.read_agi_env(stream) == {"agi_request": "tts.py", "agi_arg_1": "menu"}
    assert stream.readline() == "SHOULD NOT BE READ\n"


def test_agi_quote_escapes_quotes_and_backslashes() -> None:
    assert agi.agi_quote('say "hi" \\ bye') == '"say \\"hi\\" \\\\ bye"'


@pytest.mark.parametrize("line_break", ["\n", "\r", "\r\n"])
def test_agi_quote_keeps_a_value_in_one_command(line_break: str) -> None:
    assert agi.agi_quote(f"one{line_break}HANGUP") == '"one HANGUP"'
