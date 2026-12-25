"""Unit tests for `telephony_harness.audio`, on made-up signals: no recordings needed."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from scipy.io import wavfile

from telephony_harness.audio import (
    NoAudioError,
    compare,
    fingerprint,
    fingerprint_file,
    longest_silence,
    read_samples,
)

RATE = 8000


def tones(*frequencies: float, seconds: float = 2.0, amplitude: float = 0.3) -> np.ndarray:
    times = np.arange(int(seconds * RATE)) / RATE
    return sum(amplitude * np.sin(2 * np.pi * f * times) for f in frequencies)


def noise(seconds: float = 2.0, amplitude: float = 0.01, seed: int = 1) -> np.ndarray:
    return amplitude * np.random.default_rng(seed).standard_normal(int(seconds * RATE))


def test_the_same_sound_with_a_little_noise_matches() -> None:
    a = fingerprint(RATE, tones(440, 1200) + noise(seed=1))
    b = fingerprint(RATE, tones(440, 1200) + noise(seed=2))
    difference = compare(a, b)
    assert difference.correlation > 0.95
    assert difference.level < 0.5
    assert difference.duration == 0


def test_different_tones_do_not_match() -> None:
    a = fingerprint(RATE, tones(440, 1200) + noise(seed=1))
    b = fingerprint(RATE, tones(2500, 3100) + noise(seed=2))
    assert compare(a, b).correlation < 0.5


def test_a_silent_recording_cannot_be_compared() -> None:
    sound = fingerprint(RATE, tones(440) + noise())
    silence = fingerprint(RATE, np.zeros(2 * RATE))
    with pytest.raises(NoAudioError, match="second recording has no audio"):
        compare(sound, silence)
    with pytest.raises(NoAudioError, match="first recording has no audio"):
        compare(silence, sound)


def test_longest_silence_finds_the_longest_gap() -> None:
    gap = np.zeros(int(1.5 * RATE))
    samples = np.concatenate([tones(440, seconds=1), gap, tones(440, seconds=1), gap[:RATE]])
    assert longest_silence(RATE, samples) == pytest.approx(1.5, abs=0.02)
    assert longest_silence(RATE, tones(440)) == 0


def test_lengths_are_compared_in_seconds() -> None:
    short = fingerprint(RATE, tones(440, seconds=1.0))
    long = fingerprint(RATE, tones(440, seconds=3.5))
    assert compare(short, long).duration == pytest.approx(2.5)


def test_read_samples_scales_16_bit_audio_and_mixes_stereo(tmp_path: Path) -> None:
    left = (tones(440) * 32767).astype(np.int16)
    path = tmp_path / "stereo.wav"
    wavfile.write(path, RATE, np.column_stack([left, left]))

    rate, samples = read_samples(path)

    assert rate == RATE
    assert samples.ndim == 1
    assert np.max(np.abs(samples)) == pytest.approx(0.3, abs=0.01)
    assert compare(fingerprint_file(path), fingerprint(RATE, tones(440))).correlation > 0.99


def test_an_empty_recording_is_refused() -> None:
    with pytest.raises(ValueError, match="no samples"):
        fingerprint(RATE, np.zeros(0))


def test_recordings_at_different_rates_are_refused() -> None:
    with pytest.raises(ValueError, match="sample rates"):
        compare(fingerprint(RATE, tones(440)), fingerprint(16000, tones(440)))
