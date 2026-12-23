'use client';

/**
 * `useAudioLevel`: how loud a stream is right now, read with the Web Audio API's
 * `AnalyserNode`, for a microphone level meter.
 *
 * @packageDocumentation
 */

import { useEffect, useState } from 'react';

/** How often the level is read, in milliseconds: about 20 times a second. */
export const audioLevelIntervalMs = 50;

/** The quietest level the meter shows, in dBFS; anything quieter reads as silence. */
const floorDb = -60;

/**
 * The level of some audio samples, from 0 (at or below -60 dBFS) to 1 (full scale),
 * on a decibel scale so quiet speech still moves the meter.
 *
 * @param samples - Samples from -1 to 1.
 * @returns The level, from 0 to 1.
 */
export function levelFromSamples(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  if (rms === 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - floorDb) / -floorDb));
}

/**
 * Reads how loud `stream` is, about 20 times a second. Reads 0 without a stream, or in a
 * browser without Web Audio. A muted microphone (a disabled track) reads 0 too, so the meter
 * shows what the call actually sends.
 *
 * @param stream - The stream to read, such as the visitor's microphone.
 * @returns The level, from 0 to 1.
 */
export function useAudioLevel(stream: MediaStream | undefined): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (stream === undefined || typeof AudioContext === 'undefined') return;
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      // Rounded, so a steady level doesn't re-render the phone 20 times a second.
      setLevel(Math.round(levelFromSamples(samples) * 20) / 20);
    }, audioLevelIntervalMs);
    return () => {
      clearInterval(timer);
      source.disconnect();
      void context.close();
      setLevel(0);
    };
  }, [stream]);
  return stream === undefined ? 0 : level;
}
