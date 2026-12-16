'use client';

/**
 * Drives the scroll reveal animation on `[data-reveal]` blocks.
 *
 * @packageDocumentation
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/** Where the reveal line sits when `--reveal-at` is missing: 85% of the way down the viewport. */
export const defaultRevealAt = 0.85;

/**
 * Decides whether a block should be standing, from where it sits in the page layout.
 *
 * A block stands once its top edge has scrolled above the reveal line, and lies down again
 * as soon as its top drops back below it. The rule depends only on the scroll position, so
 * scrolling up plays the animation in reverse exactly where scrolling down played it forwards.
 *
 * @param blockTop - The block's top edge, in pixels from the top of the viewport, ignoring
 *   any transform (a tilted block's box is squashed, which would move the edge).
 * @param viewportHeight - The viewport's height in pixels.
 * @param revealAt - The reveal line as a fraction of the viewport height, from the top.
 * @param atPageEnd - True when the page is scrolled to the bottom, so blocks too close to the
 *   end to ever cross the line still stand.
 * @returns True if the block should be standing.
 */
export function shouldStand(
  blockTop: number,
  viewportHeight: number,
  revealAt: number,
  atPageEnd: boolean,
): boolean {
  return atPageEnd || blockTop < viewportHeight * revealAt;
}

/**
 * Reads `--reveal-at` from the root element, such as `85%`, as a fraction.
 *
 * @returns The fraction, or {@link defaultRevealAt} when the variable is missing or invalid.
 */
export function readRevealAt(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--reveal-at').trim();
  const percent = raw.endsWith('%') ? Number(raw.slice(0, -1)) : Number.NaN;
  return percent > 0 && percent <= 100 ? percent / 100 : defaultRevealAt;
}

/**
 * Stands each `[data-reveal]` block up as its top scrolls above the reveal line
 * (`--reveal-at`), and lays it back down, in view, when scrolling up takes it below the line.
 * The look and the timing live in globals.css (`--reveal-duration`); this only flips the class.
 * Marks <html> with `reveal-ready` so the CSS failsafe knows the script is running.
 *
 * Positions come from the page layout (`offsetTop`), not from `getBoundingClientRect` or an
 * IntersectionObserver: both of those see the tilted, squashed box, so a tall block would
 * only stand once most of it had already scrolled past.
 */
export function RevealOnScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('reveal-ready');

    const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const revealAt = readRevealAt();
    let frame = 0;

    const update = () => {
      frame = 0;
      const viewportHeight = window.innerHeight;
      const atPageEnd = window.scrollY + viewportHeight >= root.scrollHeight - 1;
      for (const block of blocks) {
        const top = layoutTop(block) - window.scrollY;
        block.classList.toggle(
          'is-revealed',
          shouldStand(top, viewportHeight, revealAt, atPageEnd),
        );
      }
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    // Fonts and images can shift the layout after the first paint.
    const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(document.body);

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      resizeObserver?.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return null;
}

/** The element's top edge in page coordinates, from layout offsets, which ignore transforms. */
function layoutTop(element: HTMLElement): number {
  let top = 0;
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.offsetParent as HTMLElement | null
  ) {
    top += node.offsetTop;
  }
  return top;
}
