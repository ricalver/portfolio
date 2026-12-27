'use client';

/**
 * `useFitLevel`: how far a box's content must fold up to fit its height, so the box never
 * scrolls. Each level folds a little more; the hook steps up while the content overflows and back
 * down once the height an earlier level took fits again.
 *
 * @packageDocumentation
 */

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Options of {@link useFitLevel}. */
export interface FitLevelOptions {
  /** The box whose height is the limit. */
  readonly box: RefObject<HTMLElement | null>;
  /** The content, watched for changes of size between renders, such as a roll opening. */
  readonly watch?: RefObject<HTMLElement | null>;
  /** The height the content takes, at the level it is shown at now. */
  readonly need: () => number | undefined;
  /** The last level: folded as far as it goes. */
  readonly last: number;
  /**
   * Names what the content holds, such as a call or none: heights measured for one are not used
   * for another.
   */
  readonly content: string;
  /** False keeps level 0 and measures nothing. */
  readonly enabled?: boolean;
}

/**
 * The level a box's content is folded to.
 *
 * @param options - See {@link FitLevelOptions}.
 * @returns 0 while everything fits as it is, up to `last`.
 */
export function useFitLevel({
  box,
  watch,
  need,
  last,
  content,
  enabled = true,
}: FitLevelOptions): number {
  const [level, setLevel] = useState(0);
  const levelRef = useRef(level);
  // The height each level took, by what the content held then.
  const heights = useRef(new Map<string, number>());
  // The latest measure, for the observer, which outlives renders.
  const latest = useRef<() => void>(() => undefined);

  const measure = () => {
    const element = box.current;
    const now = levelRef.current;
    if (!enabled || element === null) {
      if (now !== 0) setLevel(0);
      return;
    }
    const needed = need();
    if (needed === undefined) return;
    const room = element.clientHeight;
    heights.current.set(`${content}|${now}`, needed);
    if (needed > room + 0.5) {
      if (now < last) setLevel(now + 1);
      return;
    }
    if (now === 0) return;
    // Unmeasured, the level before is tried: if it overflows, the next pass steps back up.
    const before = heights.current.get(`${content}|${now - 1}`);
    if (before === undefined || before <= room + 0.5) setLevel(now - 1);
  };

  // After every render, before the browser paints: a step up or down renders again at once.
  useLayoutEffect(() => {
    levelRef.current = level;
    latest.current = measure;
    measure();
  });

  useLayoutEffect(() => {
    const element = box.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(element);
    if (watch?.current) observer.observe(watch.current);
    return () => observer.disconnect();
    // The elements can change with what the box holds, so they are watched again then.
  }, [box, watch, enabled, content]);

  return enabled ? level : 0;
}
