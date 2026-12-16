/**
 * Unit tests for the scroll reveal, using a fake IntersectionObserver to play out scrolling.
 *
 * @packageDocumentation
 */

import { act, render } from '@testing-library/react';
import { RevealOnScroll } from './RevealOnScroll';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;

class FakeObserver {
  static last: FakeObserver | null = null;
  observed = new Set<Element>();
  constructor(readonly callback: Callback) {
    FakeObserver.last = this;
  }
  observe(element: Element) {
    this.observed.add(element);
  }
  unobserve(element: Element) {
    this.observed.delete(element);
  }
  disconnect() {
    this.observed.clear();
  }
  /** Simulates the browser reporting that an element scrolled into view. */
  enter(element: Element) {
    act(() => this.callback([{ target: element, isIntersecting: true }]));
  }
}

function blocks() {
  return (
    <>
      <p data-reveal>One</p>
      <p data-reveal>Two</p>
    </>
  );
}

describe('RevealOnScroll', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    document.documentElement.className = '';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks <html> as ready and watches every block', () => {
    render(
      <>
        {blocks()}
        <RevealOnScroll />
      </>,
    );
    expect(document.documentElement).toHaveClass('reveal-ready');
    expect(FakeObserver.last?.observed.size).toBe(2);
  });

  it('stands a block up once it scrolls into view, and stops watching it', () => {
    const { getByText } = render(
      <>
        {blocks()}
        <RevealOnScroll />
      </>,
    );
    const one = getByText('One');
    FakeObserver.last?.enter(one);

    expect(one).toHaveClass('is-revealed');
    expect(getByText('Two')).not.toHaveClass('is-revealed');
    expect(FakeObserver.last?.observed.has(one)).toBe(false);
  });

  it('shows everything at once where IntersectionObserver is missing', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    // @ts-expect-error: removing the API to simulate an old browser
    delete window.IntersectionObserver;
    const { getByText } = render(
      <>
        {blocks()}
        <RevealOnScroll />
      </>,
    );
    expect(getByText('One')).toHaveClass('is-revealed');
    expect(getByText('Two')).toHaveClass('is-revealed');
  });
});
