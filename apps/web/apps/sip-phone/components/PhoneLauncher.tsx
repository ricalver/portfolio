'use client';

/**
 * `PhoneLauncher`: the round button in the window's corner that opens the phone.
 *
 * After each page load, after a short wait, a hint rolls out to the button's left while the
 * phone icon spins in place, then rolls back. It also rolls out while the pointer is on the button.
 * During a call the button shows the call's timer, and a red mark on its upper left says a problem
 * needs the visitor.
 *
 * @packageDocumentation
 */

import { Phone } from 'lucide-react';
import { useEffect, useRef, useState, type Ref } from 'react';
import { cn } from '@/lib/utils';
import { formatDuration, type PhoneLabels } from './labels';
import { usePhoneTheme } from './LookFields';
import styles from './phone.module.css';

/** How long after the page loads the hint slides out, in milliseconds. */
export const hintDelayMs = 3000;
/** How long the hint stays out, in milliseconds, not counting the 0.7 s roll each way. */
export const hintShownMs = 5000;

/** Props of {@link PhoneLauncher}. */
export interface PhoneLauncherProps {
  /** Hidden while the phone is open. */
  readonly hidden: boolean;
  /** Opens the phone. */
  readonly onOpen: () => void;
  /** The id of the phone's window, which the button controls. */
  readonly controls: string;
  /** Seconds into the call, while there is one; the button then shows them. */
  readonly callSeconds: number | undefined;
  /** Whether a call is under way, answered or not. */
  readonly busy: boolean;
  /** Whether a problem needs the visitor. */
  readonly problem: boolean;
  /** The phone's words. */
  readonly labels: PhoneLabels;
  /** The button, so focus can come back to it. */
  readonly ref?: Ref<HTMLButtonElement>;
}

/**
 * Whether the hint is out: from {@link hintDelayMs} after the page loads, for
 * {@link hintShownMs}, and while the pointer is on the button.
 */
function useHint(on: boolean) {
  const [timed, setTimed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const ran = useRef(false);
  useEffect(() => {
    // Once a page load: later openings and closings of the phone don't bring it back.
    if (!on || ran.current) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const show = setTimeout(() => {
      ran.current = true;
      setTimed(true);
      hide = setTimeout(() => setTimed(false), hintShownMs);
    }, hintDelayMs);
    return () => {
      clearTimeout(show);
      if (hide !== undefined) clearTimeout(hide);
      setTimed(false);
    };
  }, [on]);
  return {
    shown: on && (timed || hovered),
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
  };
}

/**
 * The corner button and its hint.
 *
 * @param props - See {@link PhoneLauncherProps}.
 * @returns The button, placed by the caller.
 */
export function PhoneLauncher({
  hidden,
  onOpen,
  controls,
  callSeconds,
  busy,
  problem,
  labels,
  ref,
}: PhoneLauncherProps) {
  const hint = useHint(!hidden);
  const theme = usePhoneTheme();
  const live = callSeconds !== undefined;
  const name = labels.open + (busy ? labels.openInCall : '') + (problem ? labels.openProblem : '');
  return (
    // The pointer stays "on" while it is over the hint too.
    <div
      data-phone-theme={theme}
      onPointerEnter={hint.onPointerEnter}
      onPointerLeave={hint.onPointerLeave}
      className={cn(
        styles.theme,
        'relative size-15',
        // It pops back as the window shrinks into it, so the visitor sees where it went.
        'animate-in fade-in-0 zoom-in-75 duration-200 transition-none motion-reduce:animate-none',
        hidden && 'hidden',
      )}
    >
      <div
        aria-hidden="true"
        data-shown={hint.shown}
        className={cn(
          styles.launcher,
          styles.hint,
          'absolute right-0 bottom-0 flex h-15 w-max items-center rounded-full pr-[76px] pl-6 text-[0.95rem] whitespace-nowrap',
        )}
      >
        {labels.hint}
      </div>
      <button
        ref={ref}
        type="button"
        aria-label={name}
        aria-controls={controls}
        aria-expanded={hidden}
        onClick={onOpen}
        data-spins={hint.shown}
        className={cn(
          styles.launcher,
          styles.spins,
          live && styles.launcherLive,
          'absolute right-0 bottom-0 flex h-15 min-w-15 cursor-pointer items-center justify-center gap-2.5 rounded-full text-foreground',
          'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring',
          live && 'pr-5 pl-[18px] text-base font-semibold tabular-nums',
        )}
      >
        <Phone aria-hidden="true" className={cn('size-6', live && 'text-green-300')} />
        {live ? <span aria-hidden="true">{formatDuration(callSeconds)}</span> : null}
        {problem ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -left-0.5 size-5 rounded-full bg-(--phone-badge) text-center text-[13px] leading-5 font-bold text-white"
          >
            !
          </span>
        ) : null}
      </button>
    </div>
  );
}
