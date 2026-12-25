"""Unit tests for telling the caller from the prompt's own echo."""

from __future__ import annotations

import math
from array import array

import pytest

from call_apps.prompt_echo import Gate, Prompt, Word, loudness, spoken_phrases, words_of

PROMPT = Prompt((Word("echo", 2.0), Word("test", 2.3), Word("four", 4.5)), 5.0)
"""A prompt of 5 seconds that ends with "four"."""


@pytest.mark.parametrize(
    ("text", "start", "expected"),
    [
        ("echo", 2.0, True),
        ("echo", 1.8, True),
        ("echo", 2.6, True),
        ("echo", 1.5, False),
        ("echo", 2.8, False),
        ("one", 2.0, False),
        ("four", 5.1, True),
        ("four", 5.3, False),
    ],
)
def test_a_word_the_prompt_just_said_may_be_its_echo(
    text: str, start: float, expected: bool
) -> None:
    assert PROMPT.may_echo(Word(text, start)) is expected


def test_only_the_words_that_may_be_echo_are_dropped() -> None:
    echo, own = Word("four", 4.6), Word("four", 3.0)
    assert PROMPT.without_echo([own, echo]) == (own,)
    assert PROMPT.without_echo([echo]) == ()


def test_an_unknown_sound_spoils_the_rest_only_while_the_prompt_plays() -> None:
    assert PROMPT.without_echo([Word("[unk]", 3.5), Word("one", 3.8)]) == ()
    after = (Word("[unk]", 6.0), Word("one", 6.3))
    assert PROMPT.without_echo(after) == after


def test_a_prompt_without_words_has_no_echo() -> None:
    assert not Prompt().may_echo(Word("one", 0.1))


def test_words_of_reads_final_results_only() -> None:
    final = {"result": [{"word": "one", "start": 1.5, "end": 1.8, "conf": 0.7}], "text": "one"}
    assert words_of(final) == (Word("one", 1.5, 0.7),)
    assert words_of({"partial": "one"}) == ()


def test_spoken_phrases_splits_a_prompt_at_its_pauses() -> None:
    text = "Thanks for calling. Press or say one, or 2 for the DTMF echo app."
    assert spoken_phrases(text) == [
        "thanks for calling",
        "press or say one",
        "or for the dtmf echo app",
    ]


def tone(level: float) -> bytes:
    """Returns a square wave of 100 samples at ``level`` dB."""
    size = round(32768 * 10 ** (level / 20))
    return array("h", [size, -size] * 50).tobytes()


def test_loudness_is_in_db_below_the_loudest() -> None:
    assert loudness(tone(-20)) == pytest.approx(-20, abs=0.1)
    assert loudness(bytes(200)) == loudness(b"") == -math.inf


def test_the_gate_silences_faint_sounds_but_keeps_those_around_a_voice() -> None:
    faint, voice = tone(-50), tone(-20)
    gate = Gate(-40)
    pieces = [faint, faint, faint, voice, faint, faint, faint, faint]
    sent = [gate.push(piece) for piece in pieces] + [gate.flush()]
    silence = bytes(len(faint))
    assert sent == [b"", silence, silence, faint, voice, faint, faint, silence, faint]
