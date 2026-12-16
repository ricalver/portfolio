/**
 * Unit tests for the scroll reveal. jsdom has no layout, so each test gives the blocks a
 * position in the page, sets the scroll position, and fires a scroll event.
 *
 * @packageDocumentation
 */

import { act, render } from '@testing-library/react';
import { RevealOnScroll, defaultRevealAt, readRevealAt, shouldStand } from './RevealOnScroll';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const viewportHeight = 800;
const pageHeight = 5000;

/** Gives an element a fixed top edge in the page, as layout would. */
function placeAt(element: HTMLElement, top: number) {
  Object.defineProperty(element, 'offsetTop', { configurable: true, value: top });
}

/** Scrolls the fake window and lets the component react. */
function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: y });
    window.dispatchEvent(new Event('scroll'));
  });
}

/**
 * Renders two blocks: One at 1000px and Two at 3000px down the page.
 * With an 800px viewport and the line at 85% (680px), One stands from scrollY 321.
 */
function renderBlocks() {
  const view = render(
    <>
      <p
        data-reveal
        ref={(element) => {
          if (element) placeAt(element, 1000);
        }}
      >
        One
      </p>
      <p
        data-reveal
        ref={(element) => {
          if (element) placeAt(element, 3000);
        }}
      >
        Two
      </p>
      <RevealOnScroll />
    </>,
  );
  return { one: view.getByText('One'), two: view.getByText('Two') };
}

describe('shouldStand', () => {
  it.each([
    { top: 679, expected: true, why: 'top just above the line' },
    { top: 680, expected: false, why: 'top exactly on the line' },
    { top: -2000, expected: true, why: 'scrolled far above the viewport' },
    { top: 900, expected: false, why: 'still below the viewport' },
  ])('is $expected when the $why', ({ top, expected }) => {
    expect(shouldStand(top, viewportHeight, 0.85, false)).toBe(expected);
  });

  it('stands every block once the page is scrolled to the end', () => {
    expect(shouldStand(790, viewportHeight, 0.85, true)).toBe(true);
  });
});

describe('readRevealAt', () => {
  afterEach(() => document.documentElement.style.removeProperty('--reveal-at'));

  it('reads a percentage from --reveal-at', () => {
    document.documentElement.style.setProperty('--reveal-at', '60%');
    expect(readRevealAt()).toBe(0.6);
  });

  it.each(['', '0%', '150%', '12px'])('falls back to the default for %j', (value) => {
    document.documentElement.style.setProperty('--reveal-at', value);
    expect(readRevealAt()).toBe(defaultRevealAt);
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
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: pageHeight,
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks <html> as ready and leaves blocks below the line lying down', () => {
    const { one, two } = renderBlocks();
    expect(document.documentElement).toHaveClass('reveal-ready');
    expect(one).not.toHaveClass('is-revealed');
    expect(two).not.toHaveClass('is-revealed');
  });

  it('stands a block up once its top scrolls above the line', () => {
    const { one, two } = renderBlocks();
    scrollTo(320);
    expect(one).not.toHaveClass('is-revealed');

    scrollTo(321);
    expect(one).toHaveClass('is-revealed');
    expect(two).not.toHaveClass('is-revealed');
  });

  it('lays a block down while it is still in view when scrolling back up', () => {
    const { one } = renderBlocks();
    scrollTo(600);
    expect(one).toHaveClass('is-revealed');

    // One's top is now 700px down an 800px viewport: below the line but still on screen.
    scrollTo(300);
    expect(one).not.toHaveClass('is-revealed');
  });

  it('keeps a block standing when scrolling down takes it above the viewport', () => {
    const { one } = renderBlocks();
    scrollTo(2500);
    expect(one).toHaveClass('is-revealed');
  });

  it('stands it up again on the next pass down', () => {
    const { one } = renderBlocks();
    scrollTo(600);
    scrollTo(0);
    scrollTo(600);
    expect(one).toHaveClass('is-revealed');
  });

  it('stands every block at the end of the page, even one too low to reach the line', () => {
    const { two } = renderBlocks();
    // Max scroll is 4200; Two (top 3000) would need 2321, so make it sit very low instead.
    placeAt(two, 4900);
    scrollTo(pageHeight - viewportHeight);
    expect(two).toHaveClass('is-revealed');
  });

  it('stops listening when it unmounts', () => {
    const view = render(<RevealOnScroll />);
    const removed = vi.spyOn(window, 'removeEventListener');
    view.unmount();
    expect(removed).toHaveBeenCalledWith('scroll', expect.any(Function));
  });
});
