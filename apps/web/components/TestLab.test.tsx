/**
 * Unit tests for the `/tests` page's demo runner and run browser working together.
 *
 * @packageDocumentation
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  demoCooldownMs,
  demoSteps,
  starterSelection,
  stepEndTimes,
} from '@/lib/test-runs/demo-run';
import { sampleRuns } from '@/lib/test-runs/sample';
import { TestLab } from './TestLab';

const starters = starterSelection(sampleRuns);
const count = starters.testIds.size;
const steps = demoSteps(sampleRuns, starters);
const runTime = stepEndTimes(steps).at(-1) ?? 0;

// Radix measures its controls; jsdom has no layout to measure.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('TestLab', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The runner's status line, the first live region on the page. */
  const status = () =>
    within(screen.getByRole('region', { name: 'Run the tests' })).getByRole('status');

  it('says it is a demo and starts with a few tests picked', () => {
    render(<TestLab file={sampleRuns} />);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Not started.');
    expect(screen.getByRole('button', { name: `Tests ${count} tests` })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Browsers Chromium' })).toBeEnabled();
  });

  it('plays a run, then shows it as the picked run in the browser', () => {
    render(<TestLab file={sampleRuns} />);
    fireEvent.click(screen.getByRole('button', { name: `Run ${count} tests` }));
    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Tests/ })).toBeDisabled();
    expect(screen.queryByRole('radio', { name: /Your run 1/ })).toBeNull();

    // The panel checks the clock every 250 ms, so allow one check past the last line.
    act(() => vi.advanceTimersByTime(runTime + 250));
    expect(status()).toHaveTextContent(`Done: ${count} of ${count} passed`);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getAllByRole('radio', { name: /Your run 1/ })).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
    expect(screen.getByText(`${count} tests match.`)).toBeInTheDocument();
  });

  it('waits before the next run, and keeps both runs', () => {
    render(<TestLab file={sampleRuns} />);
    const run = () => screen.getByRole('button', { name: `Run ${count} tests` });
    fireEvent.click(run());
    act(() => vi.advanceTimersByTime(runTime + 250));
    expect(run()).toBeDisabled();

    act(() => vi.advanceTimersByTime(demoCooldownMs));
    expect(run()).toBeEnabled();
    fireEvent.click(run());
    act(() => vi.advanceTimersByTime(runTime + 250));
    expect(screen.getByRole('radio', { name: /Your run 2/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Your run 1/ })).not.toBeChecked();

    // Three runs at most: the two new ones pushed out the oldest two.
    const runs = within(screen.getByRole('radiogroup', { name: 'Run' })).getAllByRole('radio');
    expect(runs).toHaveLength(3);
    expect(screen.queryByRole('radio', { name: /Run 2476/ })).toBeNull();
  });

  it('shows the run history as a table', () => {
    render(<TestLab file={sampleRuns} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Run history' });
    expect(within(table).getAllByRole('row')).toHaveLength(sampleRuns.history.length + 1);
    expect(within(table).getByRole('row', { name: /2476.* 2 9 7 min 12 s$/ })).toBeInTheDocument();
  });

  it('picks tests from a tree of folders and files', () => {
    render(<TestLab file={sampleRuns} />);
    fireEvent.click(screen.getByRole('button', { name: /^Tests/ }));
    const menu = within(screen.getByRole('dialog', { name: 'Pick tests' }));

    expect(menu.getByRole('checkbox', { name: /^hero\.spec\.ts/ })).toBeChecked();
    expect(menu.getByRole('checkbox', { name: /^site/ })).toHaveAttribute('aria-checked', 'mixed');
    expect(menu.queryByRole('checkbox', { name: /favicon/ })).toBeNull();

    fireEvent.click(menu.getByRole('checkbox', { name: /^site/ }));
    expect(menu.getByRole('checkbox', { name: /^header\.spec\.ts/ })).toBeChecked();
    fireEvent.click(menu.getByRole('checkbox', { name: /^site/ }));
    expect(menu.getByRole('checkbox', { name: /^site/ })).not.toBeChecked();

    fireEvent.click(menu.getByRole('button', { name: 'Contents of crawlers.spec.ts' }));
    fireEvent.click(menu.getByRole('checkbox', { name: 'allows the pages and names the sitemap' }));
    expect(menu.getByRole('checkbox', { name: /^crawlers\.spec\.ts/ })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
  });

  it('searches for words typed before the page was interactive', () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(<TestLab file={sampleRuns} />);
    document.body.append(container);
    within(container).getByRole<HTMLInputElement>('searchbox').value = 'Copy link puts';

    render(<TestLab file={sampleRuns} />, { container, hydrate: true });
    expect(screen.getByRole('searchbox')).toHaveValue('Copy link puts');
    expect(screen.getByText('1 test matches.')).toBeInTheDocument();
  });
});
