/**
 * Unit tests for the paged test list: which rows show, and when pages slide.
 *
 * @packageDocumentation
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import {
  resetIntersectionMocking,
  setupIntersectionMocking,
} from 'react-intersection-observer/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logistic, PagedTests } from '@/components/features/test-lab/PagedTests';
import type { TestCase } from '@/lib/test-runs/model';
import { savedLive } from '@/lib/test-runs/saved';

const sample = savedLive.report.tests[0]!;
const tests: TestCase[] = Array.from({ length: 230 }, (_, index) => ({
  ...sample,
  id: `t${index + 1}`,
  title: `Test ${index + 1}`,
}));

/** The slides that were started: each one's first and last position. */
let slides: { from: unknown; to: unknown; animation: { onfinish?: () => void } }[] = [];
let lessMotion = false;

function List({ size = 50 }: { size?: number }) {
  const [pageSize, setPageSize] = useState(size);
  return (
    <PagedTests
      tests={tests}
      pageSize={pageSize}
      onPageSize={setPageSize}
      renderTest={(test) => <li key={test.id}>{test.title}</li>}
    />
  );
}

const controls = () => within(screen.getByRole('navigation', { name: 'Pages of tests' }));
const press = (name: string) => fireEvent.click(controls().getByRole('button', { name }));
/** The titles in the list that visitors can reach. */
const titles = () =>
  within(screen.getByRole('list', { name: 'Tests' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

beforeEach(() => {
  setupIntersectionMocking(vi.fn);
  slides = [];
  lessMotion = false;
  vi.stubGlobal('matchMedia', () => ({ matches: lessMotion }));
  Element.prototype.scrollIntoView = vi.fn();
  // jsdom has no animations.
  Element.prototype.animate = vi.fn((frames: Keyframe[]) => {
    const animation: { cancel: () => void; onfinish?: () => void } = { cancel: vi.fn() };
    slides.push({ from: frames[0]!.transform, to: frames.at(-1)!.transform, animation });
    return animation as unknown as Animation;
  }) as unknown as typeof Element.prototype.animate;
});

afterEach(() => {
  resetIntersectionMocking();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

describe('PagedTests', () => {
  it('goes to the next, last, previous and first page', () => {
    render(<List />);
    expect(controls().getByText('1–50 of 230')).toBeInTheDocument();
    press('Next page');
    expect(titles()).toEqual(tests.slice(50, 100).map(({ title }) => title));
    press('Last page');
    expect(titles()).toEqual(tests.slice(200).map(({ title }) => title));
    expect(controls().getByText('201–230 of 230')).toBeInTheDocument();
    expect(controls().getByRole('button', { name: 'Next page' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    press('Next page');
    expect(controls().getByText('201–230 of 230')).toBeInTheDocument();
    press('Previous page');
    expect(controls().getByText('151–200 of 230')).toBeInTheDocument();
    press('First page');
    expect(titles()).toHaveLength(50);
  });

  it('slides the new page in from the side it comes from, then drops the old one', () => {
    const { container } = render(<List size={25} />);
    press('Next page');
    expect(slides).toMatchObject([
      { from: 'translateX(100%)', to: 'translateX(0%)' },
      { from: 'translateX(0%)', to: 'translateX(-100%)' },
    ]);
    // Both show, but only the new one can be reached.
    expect(container.querySelectorAll('ul')).toHaveLength(2);
    expect(titles()[0]).toBe('Test 26');
    act(() => slides[0]!.animation.onfinish?.());
    expect(container.querySelectorAll('ul')).toHaveLength(1);
    press('Previous page');
    expect(slides[2]).toMatchObject({ from: 'translateX(-100%)', to: 'translateX(0%)' });
  });

  it('does not slide pages of 100 rows or more', () => {
    render(<List size={100} />);
    press('Next page');
    expect(titles()).toHaveLength(100);
    expect(slides).toEqual([]);
  });

  it('does not slide for visitors who asked for less motion', () => {
    lessMotion = true;
    const { container } = render(<List size={10} />);
    press('Next page');
    expect(titles()[0]).toBe('Test 11');
    expect(slides).toEqual([]);
    expect(container.querySelectorAll('ul')).toHaveLength(1);
  });
});

describe('logistic', () => {
  it('runs from 0 to 1, slow at both ends and fastest halfway', () => {
    const pace = (at: number) => logistic(at + 0.05) - logistic(at - 0.05);
    expect(logistic(0)).toBe(0);
    expect(logistic(1)).toBe(1);
    expect(logistic(0.5)).toBeCloseTo(0.5);
    expect(pace(0.5)).toBeGreaterThan(5 * pace(0.05));
    expect(pace(0.95)).toBeCloseTo(pace(0.05));
  });
});
