"""Unit tests for telling the caller from the prompt's own echo."""

from __future__ import annotations

import pytest

from ivr_agi.prompt_echo import Prompt, Word, spoken_phrases, words_of

PROMPT = Prompt((Word("echo", 2.0), Word("test", 2.3), Word("four", 4.5)), 5.0)
"""A prompt of 5 seconds that ends with "four"."""


@pytest.mark.parametrize(
    ("text", "start", "expected"),
    [
        ("echo", 2.0, True),
        ("echo", 1.8, True),
        ("echo", 2.9, True),
        ("echo", 1.5, False),
        ("echo", 3.1, False),
        ("one", 2.0, False),
        ("four", 5.3, True),
        ("four", 5.6, False),
    ],
)
def test_a_word_the_prompt_just_said_may_be_its_echo(
    text: str, start: float, expected: bool
) -> None:
    assert PROMPT.may_echo([Word(text, start)]) is expected


def test_an_unknown_sound_may_be_an_echo_only_while_the_prompt_plays() -> None:
    assert PROMPT.may_echo([Word("[unk]", 3.5), Word("one", 3.8)])
    assert not PROMPT.may_echo([Word("[unk]", 6.0), Word("one", 6.3)])


def test_a_prompt_without_words_has_no_echo() -> None:
    assert not Prompt().may_echo([Word("one", 0.1)])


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
