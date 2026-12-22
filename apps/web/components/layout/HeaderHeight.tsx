'use client';

/**
 * Keeps `--header-height` equal to the sticky header's real height.
 *
 * @packageDocumentation
 */
import { useEffect } from 'react';

/**
 * Measures the site header and sets `--header-height` on <html>, and again whenever the header
 * changes size (the window narrows, the name wraps, fonts load). The stylesheet uses it so a
 * jump to a #section lands below the sticky header. Before this runs, or without JavaScript,
 * the stylesheet's estimate applies. Renders nothing.
 */
export function HeaderHeight() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header');
    if (!header) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--header-height', `${header.offsetHeight}px`);
    update();
    const observer = 'ResizeObserver' in window ? new ResizeObserver(update) : null;
    observer?.observe(header);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--header-height');
    };
  }, []);
  return null;
}
