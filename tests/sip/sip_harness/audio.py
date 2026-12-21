"""Compares call recordings by their sound, with SciPy's FFT tools.

Two recordings of the same test call never match sample for sample: Piper's voice varies a
little, and network timing moves every prompt. What should stay the same is what the call
sounds like overall: how long it is, how loud, and its spectrum, the share of energy at each
frequency, which a missing prompt, a beep in place of speech, silence or noise all change.
So a recording is reduced to a `Fingerprint`, and `compare` reports how far two of them are
apart.

The spectrum is Welch's average of FFTs (`scipy.signal.welch`), in decibels, over the band
that telephone audio carries.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from scipy.io import wavfile
from scipy.signal import welch

BAND = (300.0, 3400.0)
"""The frequencies compared, in hertz: the telephone band G.711 carries."""
SEGMENT = 512
"""Samples per FFT in Welch's average: 64 ms at 8 kHz, about 16 Hz per bin."""
FLOOR = 1e-12
"""Added before taking logs, so silence gives a very low level rather than minus infinity."""


@dataclass(frozen=True)
class Fingerprint:
    """What a recording sounds like overall."""

    duration: float
    """Length in seconds."""
    level: float
    """Loudness: RMS in decibels relative to full scale."""
    spectrum: NDArray[np.float64]
    """Power at each frequency of `BAND`, in decibels."""


@dataclass(frozen=True)
class Difference:
    """How far two fingerprints are apart."""

    duration: float
    """Difference in length, in seconds."""
    level: float
    """Difference in loudness, in decibels."""
    correlation: float
    """Pearson correlation of the two spectra: 1 is the same shape, 0 unrelated."""


def read_samples(path: Path) -> tuple[int, NDArray[np.float64]]:
    """Returns a WAV file's sample rate and its samples, mono, scaled to -1..1."""
    rate, data = wavfile.read(path)
    samples = np.asarray(data, dtype=np.float64)
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    if np.issubdtype(data.dtype, np.integer):
        samples /= float(np.iinfo(data.dtype).max)
    return int(rate), samples


def fingerprint(rate: int, samples: NDArray[np.float64]) -> Fingerprint:
    """Returns the `Fingerprint` of ``samples`` taken at ``rate`` hertz."""
    if samples.size == 0:
        raise ValueError("no samples to compare")
    rms = float(np.sqrt(np.mean(samples**2)))
    frequencies, power = welch(samples, fs=rate, nperseg=min(SEGMENT, samples.size))
    band = (frequencies >= BAND[0]) & (frequencies <= BAND[1])
    return Fingerprint(
        duration=samples.size / rate,
        level=20 * np.log10(rms + FLOOR),
        spectrum=10 * np.log10(power[band] + FLOOR),
    )


def fingerprint_file(path: Path) -> Fingerprint:
    """Returns the `Fingerprint` of the WAV file at ``path``."""
    return fingerprint(*read_samples(path))


def compare(a: Fingerprint, b: Fingerprint) -> Difference:
    """Returns how far ``a`` and ``b`` are apart; both must come from the same sample rate."""
    if a.spectrum.shape != b.spectrum.shape:
        raise ValueError("the recordings have different sample rates")
    flat = np.std(a.spectrum) == 0 or np.std(b.spectrum) == 0
    correlation = 0.0 if flat else float(np.corrcoef(a.spectrum, b.spectrum)[0, 1])
    return Difference(
        duration=abs(a.duration - b.duration),
        level=abs(a.level - b.level),
        correlation=correlation,
    )
