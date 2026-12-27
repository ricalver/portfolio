'use client';

/**
 * `usePhoneSize`: the size the visitor gave the phone's window by resizing it, kept in this
 * browser only.
 *
 * @packageDocumentation
 */

import { useEffect, useState } from 'react';

/** A window size, in pixels. */
export interface PhoneSize {
  /** The width. */
  readonly width: number;
  /** The height. */
  readonly height: number;
}

/** The smallest the window can be made, so the dial pad and the controls still fit. */
export const minPhoneSize: PhoneSize = { width: 320, height: 420 };

/** Where the size is kept, in localStorage. */
export const phoneSizeKey = 'sip-phone:size';

/** How far one arrow key press on the resize handle changes the size; Shift changes it more. */
export const resizeStep = 16;

/**
 * Reads a stored size, keeping it only if it is two whole numbers at least the smallest size.
 *
 * @param stored - What localStorage held, or null.
 * @returns The size, or undefined for none.
 */
export function readPhoneSize(stored: string | null): PhoneSize | undefined {
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const { width, height } = parsed as Record<string, unknown>;
    if (!Number.isInteger(width) || !Number.isInteger(height)) return undefined;
    return clampPhoneSize({ width: width as number, height: height as number });
  } catch {
    return undefined;
  }
}

/**
 * Keeps a size at least the smallest, and at most `largest` when given.
 *
 * @param size - The size asked for.
 * @param largest - The most room there is, such as the screen less its margins.
 * @returns The size the window gets, in whole pixels.
 */
export function clampPhoneSize(size: PhoneSize, largest?: PhoneSize): PhoneSize {
  const fit = (value: number, least: number, most: number | undefined) =>
    Math.round(Math.max(least, most === undefined ? value : Math.min(value, most)));
  return {
    width: fit(size.width, minPhoneSize.width, largest?.width),
    height: fit(size.height, minPhoneSize.height, largest?.height),
  };
}

/**
 * The size the visitor resized the window to, read after hydration.
 *
 * @returns The size, or undefined until they resize it, and a function that keeps a new one or,
 *   given undefined, forgets it.
 */
export function usePhoneSize(): [PhoneSize | undefined, (next: PhoneSize | undefined) => void] {
  const [size, setSize] = useState<PhoneSize | undefined>();
  useEffect(() => {
    const stored = readPhoneSize(window.localStorage.getItem(phoneSizeKey));
    if (stored !== undefined) queueMicrotask(() => setSize(stored));
  }, []);
  const change = (next: PhoneSize | undefined) => {
    setSize(next);
    if (next === undefined) window.localStorage.removeItem(phoneSizeKey);
    else window.localStorage.setItem(phoneSizeKey, JSON.stringify(next));
  };
  return [size, change];
}
