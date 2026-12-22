'use client';

/**
 * `PhoneCard`: the browser phone as one card: status, call timer, dial pad, call, mute and
 * hang-up. Built from shadcn/ui parts; the host app passes config, words and a footer.
 *
 * @packageDocumentation
 */

import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import type { SipAdapter, WebPhoneConfig } from '../core/sip-adapter';
import { useWebPhone } from '../react/use-web-phone';
import { defaultLabels, formatDuration, statusText, type PhoneLabels } from './labels';

/** The keys of a phone's dial pad, in reading order. */
export const dialKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

/** Props of {@link PhoneCard}. */
export interface PhoneCardProps {
  /** Where each call's session comes from. */
  readonly config: WebPhoneConfig;
  /** Makes the SIP adapter for one call. */
  readonly createAdapter: () => SipAdapter;
  /** The card's heading. */
  readonly title: string;
  /** The heading's level, so the card fits the page's outline. Defaults to 2. */
  readonly headingLevel?: 2 | 3;
  /** Words to change from {@link defaultLabels}. */
  readonly labels?: Partial<PhoneLabels>;
  /** Shown under the controls, such as links to the site's privacy notice. */
  readonly footer?: ReactNode;
  /** Extra classes for the card. */
  readonly className?: string;
}

/** Whole seconds since `since`, updated every second while `since` is set. */
function useSecondsSince(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  // Until the first tick, `now` may be from before the call was answered.
  return since === undefined ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

/**
 * The phone card.
 *
 * @param props - See {@link PhoneCardProps}.
 * @returns The card.
 */
export function PhoneCard({
  config,
  createAdapter,
  title,
  headingLevel = 2,
  labels: changes,
  footer,
  className,
}: PhoneCardProps) {
  const labels: PhoneLabels = { ...defaultLabels, ...changes };
  const { state, remoteStream, call, hangUp, toggleMute, sendDigit } = useWebPhone(
    config,
    createAdapter,
  );
  const audio = useRef<HTMLAudioElement>(null);
  const headingId = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const inCall = state.status === 'in-call';
  const busy = state.status !== 'idle';
  const seconds = useSecondsSince(inCall ? state.answeredAt : undefined);

  useEffect(() => {
    if (audio.current !== null) audio.current.srcObject = remoteStream ?? null;
  }, [remoteStream]);

  // During a call, typing a digit on the keyboard presses that key.
  useEffect(() => {
    if (!inCall) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select')) return;
      if ((dialKeys as readonly string[]).includes(event.key)) sendDigit(event.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inCall, sendDigit]);

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'flex w-full max-w-sm flex-col md:max-w-xs gap-4 rounded-md border border-border bg-card p-5 text-card-foreground',
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <Heading id={headingId} className="m-0 text-lg font-semibold">
          {title}
        </Heading>
        <div className="flex min-h-[2lh] items-start justify-between gap-3 text-sm">
          {/* Announced when it changes. The timer sits outside it, or it would be read every second. */}
          <p className="m-0 min-w-0 text-muted-foreground" role="status">
            {statusText(state, labels)}
          </p>
          {inCall ? (
            <p className="m-0 shrink-0 font-mono tabular-nums">
              <span className="sr-only">{labels.callLength} </span>
              {formatDuration(seconds)}
            </p>
          ) : null}
        </div>
      </div>

      <div role="group" aria-label={labels.dialPad} className="grid grid-cols-3 gap-2">
        {dialKeys.map((key) => (
          <Button
            key={key}
            type="button"
            variant="outline"
            className="min-h-12 font-mono text-lg"
            disabled={!inCall}
            onClick={() => sendDigit(key)}
          >
            {key}
          </Button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        {busy ? (
          <Button
            type="button"
            variant="destructive"
            className="flex-1"
            disabled={state.status === 'ending'}
            onClick={hangUp}
          >
            <PhoneOff aria-hidden="true" />
            {labels.hangUp}
          </Button>
        ) : (
          <Button type="button" className="flex-1" onClick={call}>
            <Phone aria-hidden="true" />
            {labels.call}
          </Button>
        )}
        <Toggle
          variant="outline"
          className="size-11"
          aria-label={labels.mute}
          pressed={inCall && state.muted}
          disabled={!inCall}
          onPressedChange={toggleMute}
        >
          {inCall && state.muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
        </Toggle>
      </div>

      {footer === undefined ? null : <div className="text-sm text-muted-foreground">{footer}</div>}
      {/* The far end's audio. No controls: the call's own buttons are the controls. */}
      <audio ref={audio} autoPlay hidden />
    </section>
  );
}
