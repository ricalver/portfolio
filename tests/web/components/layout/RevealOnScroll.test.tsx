/**
 * Unit tests for the scroll-linked reveal. jsdom has no layout, so each test gives the
 * blocks a position and height in the page, sets the scroll position, and fires a scroll
 * event.
 *
 * @packageDocumentation
 */

import { act, render } from '@testing-library/react';
import {
  RevealOnScroll,
  readRevealLines,
  revealProgress,
} from '@/components/layout/RevealOnScroll';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const viewportHeight = 800;

/** Gives an element a fixed top edge and height in the page, as layout would. */
function place(element: HTMLElement, top: number, height: number) {
  Object.defineProperty(element, 'offsetTop', { configurable: true, value: top });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, value: height });
}

/** Scrolls the fake window and lets the component react. */
function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
    window.dispatchEvent(new Event('scroll'));
  });
}

function progressOf(element: HTMLElement) {
  return Number(element.style.getPropertyValue('--reveal-progress'));
}

/**
 * Renders one 200px block at 1000px down the page. With an 800px viewport its top enters at
 * scrollY 200 and its bottom at scrollY 400, so the block rises over those 200px of scroll.
 */
function renderBlock() {
  const view = render(
    <>
      <p
        data-reveal
        ref={(element) => {
          if (element) place(element, 1000, 200);
        }}
      >
        Block
      </p>
      <RevealOnScroll />
    </>,
  );
  return view.getByText('Block');
}

describe('revealProgress', () => {
  it.each([
    { top: 900, expected: 0, why: 'still below the viewport' },
    { top: 800, expected: 0, why: 'top edge exactly at the bottom of the viewport' },
    { top: 750, expected: 0.25, why: 'a quarter of the way in' },
    { top: 700, expected: 0.5, why: 'half way in' },
    { top: 600, expected: 1, why: 'bottom edge just entered' },
    { top: -300, expected: 1, why: 'scrolled above the viewport' },
  ])('is $expected when the block is $why', ({ top, expected }) => {
    expect(revealProgress(top, 200, viewportHeight)).toBe(expected);
  });

  it('finishes a block taller than the viewport when its top reaches the top', () => {
    expect(revealProgress(400, 2000, viewportHeight)).toBe(0.5);
    expect(revealProgress(0, 2000, viewportHeight)).toBe(1);
  });

  describe('with the lines moved up (start 90%, end 70%)', () => {
    const lines = { start: 0.9, end: 0.7, endEdge: 'bottom' } as const;

    it.each([
      { top: 720, expected: 0, why: 'top edge on the start line (720px)' },
      { top: 600, expected: 1 / 3, why: 'top edge 120px past the start line, a third of 360px' },
      { top: 360, expected: 1, why: 'bottom edge on the end line (560px)' },
    ])('is $expected when the $why', ({ top, expected }) => {
      expect(revealProgress(top, 200, viewportHeight, lines)).toBeCloseTo(expected, 5);
    });
  });

  // The small-screen setting: every block rises as its top edge goes from 100% to 85%.
  it.each([200, 2000])('finishes a %ipx block by its top edge when told to', (height) => {
    const lines = { start: 1, end: 0.85, endEdge: 'top' } as const;
    expect(revealProgress(800, height, viewportHeight, lines)).toBe(0);
    expect(revealProgress(740, height, viewportHeight, lines)).toBeCloseTo(0.5, 5);
    expect(revealProgress(680, height, viewportHeight, lines)).toBe(1);
  });

  it('counts a block within a pixel of the end as upright', () => {
    expect(revealProgress(600.6, 200, viewportHeight)).toBe(1);
    expect(revealProgress(602, 200, viewportHeight)).toBe(0.99);
  });

  it('does not divide by zero for an empty block', () => {
    expect(revealProgress(799, 0, viewportHeight)).toBe(1);
  });
});

describe('readRevealLines', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--reveal-start');
    document.documentElement.style.removeProperty('--reveal-end');
    document.documentElement.style.removeProperty('--reveal-end-edge');
  });

  it('reads both lines as fractions', () => {
    document.documentElement.style.setProperty('--reveal-start', '90%');
    document.documentElement.style.setProperty('--reveal-end', '70%');
    expect(readRevealLines()).toEqual({ start: 0.9, end: 0.7, endEdge: 'bottom' });
  });

  it('reads which edge the end line is for', () => {
    document.documentElement.style.setProperty('--reveal-end-edge', 'top');
    expect(readRevealLines().endEdge).toBe('top');
  });

  it.each(['', '150%', '12px', 'bottom'])('falls back to the bottom edge for %j', (value) => {
    document.documentElement.style.setProperty('--reveal-start', value);
    document.documentElement.style.setProperty('--reveal-end', value);
    expect(readRevealLines()).toEqual({ start: 1, end: 1, endEdge: 'bottom' });
  });
});

describe('RevealOnScroll', () => {
  beforeEach(() => {
    document.documentElement.className = '';
    vi.stubGlobal('innerHeight', viewportHeight);
    // Run each frame at once; return 0 so the component sees no frame pending.
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks <html> as ready and starts a block below the fold lying flat', () => {
    const block = renderBlock();
    expect(document.documentElement).toHaveClass('reveal-ready');
    expect(progressOf(block)).toBe(0);
  });

  it('raises the block in step with the scroll position', () => {
    const block = renderBlock();
    scrollTo(250);
    expect(progressOf(block)).toBe(0.25);
    scrollTo(300);
    expect(progressOf(block)).toBe(0.5);
    scrollTo(400);
    expect(progressOf(block)).toBe(1);
  });

  it('holds the angle when scrolling stops part way', () => {
    const block = renderBlock();
    scrollTo(300);
    act(() => window.dispatchEvent(new Event('resize')));
    expect(progressOf(block)).toBe(0.5);
  });

  it('lowers it again when scrolling reverses', () => {
    const block = renderBlock();
    scrollTo(400);
    scrollTo(350);
    expect(progressOf(block)).toBe(0.75);
    scrollTo(0);
    expect(progressOf(block)).toBe(0);
  });

  it('keeps it upright once it has scrolled above the viewport', () => {
    const block = renderBlock();
    scrollTo(3000);
    expect(progressOf(block)).toBe(1);
  });

  it('stops listening when it unmounts', () => {
    const view = render(<RevealOnScroll />);
    const removed = vi.spyOn(window, 'removeEventListener');
    view.unmount();
    expect(removed).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
