'use client';

/**
 * Drives the scroll-linked reveal on `[data-reveal]` blocks.
 *
 * @packageDocumentation
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Where the reveal starts and stops, as fractions of the viewport height from its top.
 * Set in globals.css as `--reveal-start`, `--reveal-end` and `--reveal-end-edge`.
 */
export interface RevealLines {
  /** The line the block's top edge crosses as it starts to rise. 1 is the viewport bottom. */
  start: number;
  /** The line the block's `endEdge` reaches when it is upright. 1 is the viewport bottom. */
  end: number;
  /**
   * Which edge the end line is for. With `bottom`, taller blocks rise over a longer scroll;
   * with `top`, every block rises over the same short one, whatever its height.
   */
  endEdge: 'top' | 'bottom';
}

/** The default lines: start as the top edge enters, finish as the bottom edge enters. */
export const defaultRevealLines: RevealLines = { start: 1, end: 1, endEdge: 'bottom' };

/**
 * How many pixels of scroll a block takes to stand up.
 *
 * It starts when its top edge crosses the start line and ends when its bottom edge (or its top
 * edge, see `endEdge`) reaches the end line. A block too tall to get there before its top leaves
 * the viewport finishes when its top reaches the top instead, so it is never still tilted while
 * it fills the screen.
 *
 * @param blockHeight - The block's height in pixels, ignoring any transform.
 * @param viewportHeight - The viewport's height in pixels.
 * @param lines - Where the reveal starts and stops; see {@link RevealLines}.
 * @returns The distance, at least 1.
 */
export function revealDistance(
  blockHeight: number,
  viewportHeight: number,
  lines: RevealLines = defaultRevealLines,
): number {
  const startY = lines.start * viewportHeight;
  const endY = lines.end * viewportHeight;
  const toEdge = lines.endEdge === 'top' ? 0 : blockHeight;
  return Math.max(1, Math.min(startY - endY + toEdge, startY));
}

/**
 * How far a block has stood up, from 0 (lying flat) to 1 (upright), for where it sits now. The
 * angle follows the scroll position: stop scrolling and it holds, scroll back and it lies back
 * down.
 *
 * @param blockTop - The block's top edge, in pixels from the top of the viewport, ignoring
 *   any transform (a tilted block's box is squashed, which would move the edge).
 * @param startY - The start line, in pixels from the top of the viewport.
 * @param distance - The scroll it takes to stand up; see {@link revealDistance}.
 * @returns The progress, clamped to the range 0 to 1.
 */
export function revealProgress(blockTop: number, startY: number, distance: number): number {
  const risen = startY - blockTop;
  // Within a pixel of the end counts as upright: the lines sit at fractions of the window
  // height, and a block left a fraction of a degree off upright renders its text blurred.
  if (risen >= distance - 1) return 1;
  return Math.max(0, risen / distance);
}

/**
 * Reads a block's `--reveal-start` and `--reveal-end`, such as `100%` and `80%`, and its
 * `--reveal-end-edge`, `top` or `bottom`. The root element sets them for every block, and a
 * block's own rule can change them.
 *
 * @param element - The block.
 * @returns The lines, as fractions; a missing or invalid value falls back to its default.
 */
export function readRevealLines(element: Element): RevealLines {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: number) => {
    const raw = style.getPropertyValue(name).trim();
    const percent = raw.endsWith('%') ? Number(raw.slice(0, -1)) : Number.NaN;
    return percent >= 0 && percent <= 100 ? percent / 100 : fallback;
  };
  return {
    start: read('--reveal-start', defaultRevealLines.start),
    end: read('--reveal-end', defaultRevealLines.end),
    endEdge: style.getPropertyValue('--reveal-end-edge').trim() === 'top' ? 'top' : 'bottom',
  };
}

/**
 * Sets `--reveal-progress` on each `[data-reveal]` block on every scroll frame; globals.css
 * turns it into the block's tilt and opacity (`--reveal-tilt` sets how far back it starts,
 * `--reveal-start`, `--reveal-end` and `--reveal-end-edge` where it starts and stops rising,
 * `--reveal-opacity` how faint it starts).
 * Marks <html> with `reveal-ready` so the CSS failsafe knows the script is running.
 *
 * A block can hold back for one inside it, marked `data-reveal-until`: it starts at its own top
 * edge but is upright only when that one is. Each company box does so with its first role, so a
 * tall box rises over the same scroll as the role instead of swinging up ahead of it.
 *
 * Positions come from the page layout (`offsetTop`, `offsetHeight`), not from
 * `getBoundingClientRect` or an IntersectionObserver: both of those see the tilted, squashed
 * box, so the progress would feed back on itself.
 */
export function RevealOnScroll() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('reveal-ready');

    const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    let frame = 0;

    const update = () => {
      frame = 0;
      const viewportHeight = window.innerHeight;
      // Every read comes before the first write, so the page is laid out once a frame.
      const measure = (block: HTMLElement) => {
        const lines = readRevealLines(block);
        return {
          top: layoutTop(block) - window.scrollY,
          startY: lines.start * viewportHeight,
          distance: revealDistance(block.offsetHeight, viewportHeight, lines),
        };
      };
      const progress = blocks.map((block) => {
        const { top, startY, distance } = measure(block);
        const until = block.querySelector<HTMLElement>('[data-reveal-until]');
        if (until === null) return revealProgress(top, startY, distance);
        const last = measure(until);
        // How far the block has risen by the time the inner one is upright.
        const shared = startY - (last.startY - last.distance - (last.top - top));
        return revealProgress(top, startY, Math.max(1, shared));
      });
      blocks.forEach((block, index) => {
        block.style.setProperty('--reveal-progress', (progress[index] ?? 1).toFixed(3));
      });
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };

    update();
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
