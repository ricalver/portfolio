'use client';

/**
 * `useRinger`: rings, and tells the visitor in a system notification when the page is out of
 * sight, while a call comes in to the phone.
 *
 * @packageDocumentation
 */

import { useEffect, useRef } from 'react';
import { startRingTone } from '@/apps/sip-phone/adapters/ring-tone';

/** Options of {@link useRinger}. */
export interface RingerOptions {
  /** True while a call comes in. */
  readonly ringing: boolean;
  /** The level, 0 to 1: the phone's volume. */
  readonly volume: number;
  /** The speaker to ring on, where the browser can pick one. */
  readonly speakerId?: string | undefined;
  /** The recorded ring's files, the first one the browser decodes is used; none rings a made one. */
  readonly tone?: readonly string[];
  /** The notification's title, such as `Calling you back…`. */
  readonly title: string;
  /** The notification's text, such as who calls. */
  readonly body: string;
}

/** An AudioContext that may let the page pick its speaker (Chrome and Edge). */
type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> };

/**
 * Asks whether the phone may show notifications, if the visitor hasn't answered yet. Call it
 * from a press of theirs, such as the Call button for an app that calls back, since browsers
 * ignore the question otherwise.
 */
export function askToNotify(): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  void Notification.requestPermission().catch(() => undefined);
}

/**
 * Rings while `ringing` is true, at the phone's volume. If the page can't be seen then and the
 * visitor allowed notifications, one says the call is coming in; clicking it brings the page
 * back. Both stop when the ringing does.
 *
 * @param options - See {@link RingerOptions}.
 */
export function useRinger({
  ringing,
  volume,
  speakerId,
  tone = [],
  title,
  body,
}: RingerOptions): void {
  const level = useRef<GainNode | undefined>(undefined);
  useEffect(() => {
    if (level.current !== undefined) level.current.gain.value = volume;
  }, [volume]);
  const latest = useRef({ volume, speakerId, tone, title, body });
  useEffect(() => {
    latest.current = { volume, speakerId, tone, title, body };
  }, [volume, speakerId, tone, title, body]);
  useEffect(() => {
    if (!ringing) return;
    const stops: (() => void)[] = [];
    if (typeof AudioContext !== 'undefined') {
      const audio: SinkContext = new AudioContext();
      const gain = audio.createGain();
      gain.gain.value = latest.current.volume;
      gain.connect(audio.destination);
      level.current = gain;
      const chosen = latest.current.speakerId;
      if (chosen !== undefined) audio.setSinkId?.(chosen).catch(() => undefined);
      const stopRing = startRingTone(audio, gain, latest.current.tone);
      stops.push(() => {
        stopRing();
        level.current = undefined;
        void audio.close();
      });
    }
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.visibilityState === 'hidden'
    ) {
      try {
        const notice = new Notification(latest.current.title, {
          body: latest.current.body,
          tag: 'sip-phone-incoming',
          requireInteraction: true,
        });
        notice.addEventListener('click', () => {
          window.focus();
          notice.close();
        });
        stops.push(() => notice.close());
      } catch {
        // Chrome on Android lets only service workers show notifications; the phone still rings.
      }
    }
    return () => {
      for (const stop of stops) stop();
    };
  }, [ringing]);
}
