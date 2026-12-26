'use client';

/**
 * `useKeyTones`: plays each key's DTMF tone to the visitor as they press it, since the call
 * sends keys as events that carry no sound.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useRef } from 'react';
import { playDtmf } from '@/apps/sip-phone/adapters/dtmf-tone';

/** Options of {@link useKeyTones}. */
export interface KeyTonesOptions {
  /** The level, 0 to 1: the phone's volume. */
  readonly volume: number;
  /** The speaker to play on, where the browser can pick one. */
  readonly speakerId?: string | undefined;
}

/** An AudioContext that may let the page pick its speaker (Chrome and Edge). */
type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> };

/**
 * Key tones for the visitor's own ears. The audio context opens on the first key, which is a
 * press the browser counts as the visitor's, and closes with the phone.
 *
 * @param options - See {@link KeyTonesOptions}.
 * @returns A function that plays a key's tone.
 */
export function useKeyTones({ volume, speakerId }: KeyTonesOptions): (key: string) => void {
  const context = useRef<{ audio: SinkContext; level: GainNode } | undefined>(undefined);
  const latest = useRef({ volume, speakerId });
  useEffect(() => {
    latest.current = { volume, speakerId };
    const open = context.current;
    if (open === undefined) return;
    open.level.gain.value = volume;
    open.audio.setSinkId?.(speakerId ?? '').catch(() => undefined);
  }, [volume, speakerId]);
  useEffect(
    () => () => {
      void context.current?.audio.close();
      context.current = undefined;
    },
    [],
  );
  return useCallback((key: string) => {
    if (typeof AudioContext === 'undefined') return;
    if (context.current === undefined) {
      const audio: SinkContext = new AudioContext();
      const level = audio.createGain();
      level.connect(audio.destination);
      context.current = { audio, level };
      const { speakerId: chosen } = latest.current;
      if (chosen !== undefined) audio.setSinkId?.(chosen).catch(() => undefined);
    }
    const { audio, level } = context.current;
    level.gain.value = latest.current.volume;
    playDtmf(audio, level, key);
  }, []);
}
