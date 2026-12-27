'use client';

/**
 * The test list on `/tests`, a page at a time.
 *
 * @packageDocumentation
 */

import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useInView } from 'react-intersection-observer';
import { Accordion } from '@/components/ui/accordion';
import type { TestCase } from '@/lib/test-runs/model';
import { Pagination, pageSizes } from './Pagination';

/** How many rows the first page starts with, and adds each time the visitor nears its end. */
export const batchSize = 25;

/** Pages of fewer rows than this slide over. More would be too much to move smoothly. */
const slidesBelow = 100;

const slideMs = 900;

/**
 * How far a slide has come, from 0 to 1, at `time` from 0 to 1: a logistic curve, so the list gets
 * going slowly, speeds up and slows down again, as if it had weight.
 */
export function logistic(time: number): number {
  const steepness = 10;
  const at = (x: number) => 1 / (1 + Math.exp(-steepness * (x - 0.5)));
  return (at(time) - at(0)) / (at(1) - at(0));
}

/** Moves an element sideways along the curve. The numbers are shares of its width. */
function slide(element: HTMLElement, from: number, to: number): Animation {
  const steps = 40;
  const frames = Array.from({ length: steps + 1 }, (_, step) => {
    const x = from + (to - from) * logistic(step / steps);
    return { transform: `translateX(${x * 100}%)` };
  });
  return element.animate(frames, { duration: slideMs });
}

/** Sits below the list and reports when the visitor has scrolled close to it. */
function MoreBelow({ onVisible }: { onVisible: () => void }) {
  const { ref } = useInView({
    rootMargin: '600px 0px',
    onChange: (visible) => {
      if (visible) onVisible();
    },
  });
  return (
    <p ref={ref} className="text-muted-foreground">
      Loading more tests…
    </p>
  );
}

/**
 * The tests in pages, with the controls above and below. The first page fills in as the visitor
 * scrolls, and short pages slide over to the next one unless the visitor asked for less motion.
 */
export function PagedTests({
  tests,
  pageSize,
  onPageSize,
  renderTest,
}: {
  tests: readonly TestCase[];
  pageSize: number;
  onPageSize: (size: number) => void;
  /** Draws a test's row, with a key. */
  renderTest: (test: TestCase) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(batchSize);
  /** The page sliding out, while it does. */
  const [leaving, setLeaving] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const shownList = useRef<HTMLUListElement>(null);
  const leavingList = useRef<HTMLUListElement>(null);
  const slides = useRef<Animation[]>([]);

  const filling = page === 1 && Math.min(tests.length, pageSize) > limit;
  const rowsOf = (number: number) =>
    tests.slice(
      (number - 1) * pageSize,
      number === 1 ? Math.min(pageSize, limit) : number * pageSize,
    );

  function goTo(next: number) {
    const moves =
      pageSize < slidesBelow && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wasAt = shownList.current?.getBoundingClientRect().top ?? 0;
    for (const running of slides.current) running.cancel();
    // At once, so both pages can be measured and set moving before anything is painted.
    flushSync(() => {
      setLeaving(moves ? page : null);
      setPage(next);
      // Coming back to the first page, it is all there.
      setLimit((current) => Math.max(current, pageSize));
    });

    // A new page is read from its start.
    const start = top.current;
    const underHeader =
      parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    if (start && start.getBoundingClientRect().top < underHeader) {
      start.scrollIntoView({ behavior: 'instant' });
    }
    const [shown, old] = [shownList.current, leavingList.current];
    if (!moves || !shown || !old || !frame.current) return;
    // The old page stays where the visitor was looking, however far the page scrolled.
    old.style.top = `${wasAt - frame.current.getBoundingClientRect().top}px`;
    const side = next > page ? 1 : -1;
    const arrival = slide(shown, side, 0);
    arrival.onfinish = () => setLeaving(null);
    slides.current = [arrival, slide(old, 0, -side)];
  }

  function resize(size: number) {
    for (const running of slides.current) running.cancel();
    setLeaving(null);
    // The first row that shows stays on the page.
    setPage(Math.floor(((page - 1) * pageSize) / size) + 1);
    onPageSize(size);
  }

  const controls = { page, pageSize, total: tests.length, onPage: goTo, onPageSize: resize };
  const paged = tests.length > pageSizes[0];
  return (
    <>
      <div ref={top}>{paged ? <Pagination label="Pages of tests" live {...controls} /> : null}</div>
      <div ref={frame} className={leaving === null ? '' : 'relative overflow-clip'}>
        {[page, ...(leaving === null ? [] : [leaving])].map((number) => {
          const isLeaving = number !== page;
          return (
            <Accordion key={number} type="multiple" asChild>
              <ul
                ref={isLeaving ? leavingList : shownList}
                aria-label="Tests"
                aria-hidden={isLeaving || undefined}
                inert={isLeaving}
                className={`mt-0 mb-4 list-none border-y p-0 ${isLeaving ? 'absolute inset-x-0' : ''}`}
              >
                {rowsOf(number).map(renderTest)}
              </ul>
            </Accordion>
          );
        })}
      </div>
      {filling ? (
        // A new key per batch, so a marker still in view after loading asks for the next one.
        <MoreBelow key={limit} onVisible={() => setLimit((current) => current + batchSize)} />
      ) : null}
      {paged ? <Pagination label="Pages of tests, below the list" {...controls} /> : null}
    </>
  );
}
