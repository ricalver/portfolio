'use client';

/**
 * Turns on smooth scrolling once the visitor first clicks, taps or presses a key.
 *
 * @packageDocumentation
 */
import { useEffect } from 'react';

/**
 * Adds `smooth-scroll` to <html> at the visitor's first click, tap or key press; globals.css
 * then sets `scroll-behavior: smooth` (unless they prefer reduced motion). Not on from the
 * start, so opening an address with a #section jumps straight there: WebKit could stop a
 * smooth scroll part way while the page was still loading.
 */
export function SmoothScrollAfterInput() {
  useEffect(() => {
    const smooth = () => document.documentElement.classList.add('smooth-scroll');
    window.addEventListener('pointerdown', smooth, { once: true });
    window.addEventListener('keydown', smooth, { once: true });
    return () => {
      window.removeEventListener('pointerdown', smooth);
      window.removeEventListener('keydown', smooth);
    };
  }, []);

  return null;
}
