/**
 * The script the simulated "Run the smoke tests" demo plays back.
 *
 * @remarks
 * Prototype: nothing runs. The real version would start a small `@smoke` job through GitHub
 * Actions `workflow_dispatch` from the site's server, rate limited per visitor, and stream the
 * job's progress back. This script shows what a visitor would see while that happens.
 *
 * @packageDocumentation
 */

import { resultsFor, type RunFile } from './model';

/** One line of the simulated job log. */
export interface DemoStep {
  /** What the line says. */
  text: string;
  /** How long after the previous line it appears. */
  delayMs: number;
  /** A setup step, or one test that passed with its duration. */
  kind: 'phase' | 'test';
  /** The test's duration, for test lines. */
  durationMs?: number;
}

/** The browser project the demo runs: one browser keeps a visitor's run short. */
export const demoProject = 'chromium';

/** How long a visitor waits between runs in the demo (the real limit would be longer). */
export const demoCooldownMs = 60_000;

/**
 * The demo's log, built from the `@smoke` tests that run in {@link demoProject}, with their
 * durations from the latest sample run.
 */
export function smokeDemoSteps(file: RunFile): DemoStep[] {
  const run = file.runs[0];
  const smoke = file.tests.filter((test) => test.tags.includes('@smoke'));
  const tests: DemoStep[] = run
    ? smoke.flatMap((test) =>
        resultsFor(run, test)
          .filter((result) => result.project === demoProject)
          .map((result) => ({
            text: `${test.describe} › ${test.title}`,
            delayMs: result.durationMs,
            kind: 'test' as const,
            durationMs: result.durationMs,
          })),
      )
    : [];
  return [
    { text: 'Queued: waiting for a GitHub Actions runner', delayMs: 800, kind: 'phase' },
    { text: 'Runner ready: ubuntu-24.04, 2 workers', delayMs: 1600, kind: 'phase' },
    { text: 'Installing Chromium', delayMs: 2000, kind: 'phase' },
    {
      text: `Running ${tests.length} @smoke tests against the live site`,
      delayMs: 600,
      kind: 'phase',
    },
    ...tests,
    { text: 'Uploading the HTML report and traces', delayMs: 900, kind: 'phase' },
  ];
}

/** When each step's line appears, counted from the start of the run. */
export function stepEndTimes(steps: readonly DemoStep[]): number[] {
  const times: number[] = [];
  for (const step of steps) times.push((times.at(-1) ?? 0) + step.delayMs);
  return times;
}
