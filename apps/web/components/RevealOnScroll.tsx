'use client';

/**
 * Drives the scroll reveal animation on `[data-reveal]` blocks.
 *
 * @packageDocumentation
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Stands each `[data-reveal]` block up as it scrolls into view, and lays it back down when the
 * visitor scrolls up past it again (the block leaves through the bottom of the viewport).
 * A block that leaves through the top, because the visitor kept scrolling down, stays standing.
 * The look and the timing live in globals.css (`--reveal-duration`); this only flips the class.
 * Marks <html> with `reveal-ready` so the CSS failsafe knows the observer is running.
 */
export function RevealOnScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('reveal-ready');

    const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const reveal = (element: Element) => element.classList.add('is-revealed');
    const layDown = (element: Element) => element.classList.remove('is-revealed');

    if (!('IntersectionObserver' in window)) {
      blocks.forEach(reveal);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            reveal(entry.target);
          } else if (entry.boundingClientRect.top > (entry.rootBounds?.bottom ?? innerHeight)) {
            // Gone below the viewport: the visitor scrolled back up past it.
            layDown(entry.target);
          }
        }
      },
      // Start once a block is a little way into the viewport, not the moment its edge appears.
      { rootMargin: '0px 0px -8% 0px', threshold: 0.1 },
    );

    for (const block of blocks) observer.observe(block);
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
