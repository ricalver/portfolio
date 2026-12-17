/**
 * Unit tests for the simulated smoke test run.
 *
 * @packageDocumentation
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { sampleRuns } from '@/lib/test-runs/sample';
import { demoCooldownMs, smokeDemoSteps } from '@/lib/test-runs/smoke-demo';
import { SmokeRunDemo } from './SmokeRunDemo';

const steps = smokeDemoSteps(sampleRuns);
const testCount = steps.filter((step) => step.kind === 'test').length;

const runTime = steps.reduce((sum, step) => sum + step.delayMs, 0);

describe('SmokeRunDemo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays only @smoke tests, each in Chromium', () => {
    expect(testCount).toBeGreaterThan(0);
    const smokeTitles = sampleRuns.tests
      .filter((test) => test.tags.includes('@smoke') && test.projects.includes('chromium'))
      .map((test) => `${test.describe} › ${test.title}`);
    expect(steps.filter((step) => step.kind === 'test').map((step) => step.text)).toEqual(
      smokeTitles,
    );
  });

  it('says it is a demo and has not started', () => {
    render(<SmokeRunDemo file={sampleRuns} />);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Not started.');
    expect(screen.queryByRole('list', { name: 'Job log' })).toBeNull();
  });

  it('runs through every step, then waits out the cooldown before running again', () => {
    render(<SmokeRunDemo file={sampleRuns} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run the smoke tests' }));

    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled();
    // The panel checks the clock every 250 ms, so allow one check past the first line.
    act(() => vi.advanceTimersByTime(steps[0]!.delayMs + 250));
    expect(screen.getByRole('status')).toHaveTextContent(steps[0]!.text);

    act(() => vi.advanceTimersByTime(runTime));
    expect(screen.getByRole('status')).toHaveTextContent(
      new RegExp(`^Done: ${testCount} of ${testCount} tests passed`),
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', String(testCount));
    expect(screen.getByRole('button', { name: 'Run again' })).toBeDisabled();
    expect(screen.getByText(/Next run in/)).toHaveTextContent(`${demoCooldownMs / 1000} s`);

    act(() => vi.advanceTimersByTime(demoCooldownMs));
    expect(screen.getByRole('button', { name: 'Run again' })).toBeEnabled();
    expect(screen.queryByText(/Next run in/)).toBeNull();
  });
});
