'use client';

/**
 * `HintCard`: the small card beside the phone's corner button whose message fades from one to
 * the next, so the phone gets noticed without pulling at the eye.
 *
 * @packageDocumentation
 */

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** How long each message shows, in milliseconds. */
export const hintMilliseconds = 4000;
/** How long the fade between messages takes, in milliseconds. */
export const hintFadeMilliseconds = 400;

/** Props of {@link HintCard}. */
export interface HintCardProps {
  /** The messages, shown in turn. */
  readonly hints: readonly string[];
  /** Extra classes, such as for placing it. */
  readonly className?: string;
}

/**
 * The hint card. It only decorates the corner button, which carries the accessible name, so
 * screen readers skip it. With reduced motion it keeps to the first message.
 *
 * @param props - See {@link HintCardProps}.
 * @returns The card, or nothing without messages.
 */
export function HintCard({ hints, className }: HintCardProps) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    if (hints.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const timer = setInterval(() => {
      setShown(false);
      swap = setTimeout(() => {
        setIndex((current) => (current + 1) % hints.length);
        setShown(true);
      }, hintFadeMilliseconds);
    }, hintMilliseconds);
    return () => {
      clearInterval(timer);
      if (swap !== undefined) clearTimeout(swap);
    };
  }, [hints.length]);

  const hint = hints[index % Math.max(1, hints.length)];
  if (hint === undefined) return null;
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none rounded-md border border-border bg-card px-3 py-1.5 text-sm whitespace-nowrap text-card-foreground shadow-sm',
        className,
      )}
    >
      <span
        className={cn(
          'block transition-opacity duration-400 ease-in-out motion-reduce:transition-none',
          shown ? 'opacity-100' : 'opacity-0',
        )}
      >
        {hint}
      </span>
    </div>
  );
}
