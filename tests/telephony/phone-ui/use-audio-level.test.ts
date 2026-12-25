/**
 * Tests for the microphone level hook, with a fake `AudioContext`.
 *
 * @packageDocumentation
 */

import { act, renderHook } from '@testing-library/react';
import { FakeAudioContext } from './fake-audio';
import {
  audioLevelIntervalMs,
  levelFromSamples,
  useAudioLevel,
} from '@/apps/sip-phone/react/use-audio-level';

const stream = {} as MediaStream;

beforeEach(() => {
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('levelFromSamples', () => {
  it('maps silence to 0, full scale to 1, and -30 dBFS to half way', () => {
    expect(levelFromSamples(new Float32Array(8))).toBe(0);
    expect(levelFromSamples(new Float32Array(8).fill(1))).toBe(1);
    expect(levelFromSamples(new Float32Array(8).fill(10 ** (-30 / 20)))).toBeCloseTo(0.5);
    // Quieter than the floor reads as silence, not a negative level.
    expect(levelFromSamples(new Float32Array(8).fill(1e-5))).toBe(0);
  });
});

describe('useAudioLevel', () => {
  it('reads nothing, and opens no audio context, without a stream', () => {
    const { result } = renderHook(() => useAudioLevel(undefined));
    expect(result.current).toBe(0);
    expect(FakeAudioContext.made).toEqual([]);
  });

  it('follows the stream as it gets louder and quieter', () => {
    const { result } = renderHook(() => useAudioLevel(stream));
    expect(FakeAudioContext.made[0]?.sources).toEqual([stream]);
    FakeAudioContext.amplitude = 0.5;
    act(() => vi.advanceTimersByTime(audioLevelIntervalMs));
    expect(result.current).toBeGreaterThan(0.8);
    FakeAudioContext.amplitude = 0;
    act(() => vi.advanceTimersByTime(audioLevelIntervalMs));
    expect(result.current).toBe(0);
  });

  it('closes its audio context when the stream goes away', () => {
    const { rerender } = renderHook(({ source }) => useAudioLevel(source), {
      initialProps: { source: stream as MediaStream | undefined },
    });
    rerender({ source: undefined });
    expect(FakeAudioContext.made[0]?.closed).toBe(true);
  });

  it('reads 0 in a browser without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    const { result } = renderHook(() => useAudioLevel(stream));
    expect(result.current).toBe(0);
  });
});
