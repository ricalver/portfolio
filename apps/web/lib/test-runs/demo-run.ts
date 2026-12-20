/**
 * The simulated test run: what a visitor can pick, the job log it plays back, and the finished
 * run it adds to the run browser.
 *
 * @remarks
 * Prototype: nothing runs. The real version would start a GitHub Actions job through
 * `workflow_dispatch` from the site's server, rate limited per visitor, and stream the job's
 * progress back. This replays the latest recorded run's results for the picked tests.
 *
 * @packageDocumentation
 */

import {
  projectLabel,
  resultsFor,
  type ProjectResult,
  type RunFile,
  type TestCase,
  type TestRun,
} from './model';

/** The tests and browser projects picked for a run. */
export interface DemoSelection {
  /** Ids of the picked tests. */
  testIds: ReadonlySet<string>;
  /** Names of the picked projects, such as `webkit`. */
  projects: ReadonlySet<string>;
}

/** One line of the simulated job log. */
export interface DemoStep {
  /** What the line says. */
  text: string;
  /** How long after the previous line it appears. */
  delayMs: number;
  /** A setup step, or one finished test. */
  kind: 'phase' | 'test';
  /** The test's result, for test lines. */
  result?: ProjectResult;
}

/** How long a visitor waits between runs in the demo (the real limit would be longer). */
export const demoCooldownMs = 10_000;

/** The longest the tests take to play back; bigger runs are sped up to fit. */
export const demoPlaybackMs = 20_000;

/** Spec files picked before the visitor changes anything: short ones, easy to read. */
export const starterFiles: readonly string[] = ['site/hero.spec.ts', 'site/photo.spec.ts'];

/** The few tests in {@link starterFiles}, in Chromium. */
export function starterSelection(file: RunFile): DemoSelection {
  const starters = file.tests.filter((test) => starterFiles.includes(test.file));
  return { testIds: new Set(starters.map((test) => test.id)), projects: new Set(['chromium']) };
}

/** The tests tagged `@smoke`. */
export function smokeTests(file: RunFile): TestCase[] {
  return file.tests.filter((test) => test.tags.includes('@smoke'));
}

/**
 * The recorded result of every picked test in every picked project it runs in, one project
 * after another. Empty when nothing picked runs together, such as API tests in WebKit.
 */
export function pickedResults(
  file: RunFile,
  selection: DemoSelection,
): { test: TestCase; result: ProjectResult }[] {
  const recorded = file.runs[0];
  if (!recorded) return [];
  const tests = file.tests.filter((test) => selection.testIds.has(test.id));
  return file.projects
    .filter((project) => selection.projects.has(project))
    .flatMap((project) =>
      tests.flatMap((test) =>
        resultsFor(recorded, test)
          .filter((result) => result.project === project)
          .map((result) => ({ test, result })),
      ),
    );
}

/** The browser each project needs installed; the API project needs none. */
const engines: Record<string, string> = {
  chromium: 'Chromium',
  'mobile-chrome': 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
  'mobile-safari': 'WebKit',
};

/** The job log for a selection: setup, one line per result, and the report upload. */
export function demoSteps(file: RunFile, selection: DemoSelection): DemoStep[] {
  const picked = pickedResults(file, selection);
  const recordedMs = picked.reduce((sum, { result }) => sum + result.durationMs, 0);
  const speed = Math.min(1, demoPlaybackMs / Math.max(1, recordedMs));
  const browsers = new Set(picked.flatMap(({ result }) => engines[result.project] ?? []));
  const install: DemoStep[] = browsers.size
    ? [{ text: `Installing ${[...browsers].join(', ')}`, delayMs: 1200, kind: 'phase' }]
    : [];
  return [
    { text: 'Queued: waiting for a GitHub Actions runner', delayMs: 800, kind: 'phase' },
    { text: 'Runner ready: ubuntu-24.04, 2 workers', delayMs: 1200, kind: 'phase' },
    ...install,
    { text: `Running ${countLabel(picked.length, 'test')}`, delayMs: 600, kind: 'phase' },
    ...picked.map(({ test, result }): DemoStep => ({
      text: `[${projectLabel(result.project)}] ${test.describe} › ${test.title}`,
      delayMs: result.durationMs * speed,
      kind: 'test',
      result,
    })),
    { text: 'Uploading the HTML report and traces', delayMs: 900, kind: 'phase' },
  ];
}

/** When each step's line appears, counted from the start of the run. */
export function stepEndTimes(steps: readonly DemoStep[]): number[] {
  const times: number[] = [];
  for (const step of steps) times.push((times.at(-1) ?? 0) + step.delayMs);
  return times;
}

/** The finished demo run, in the same shape as a CI run, holding only the picked results. */
export function demoRun(
  file: RunFile,
  selection: DemoSelection,
  { number, startedAt }: { number: number; startedAt: Date },
): TestRun {
  const picked = pickedResults(file, selection);
  const recorded = file.runs[0];
  const results: TestRun['results'] = {};
  for (const { test, result } of picked) {
    (results[test.id] ??= {})[result.project] =
      result.status === 'failed'
        ? ['failed', result.durationMs, result.error ?? '']
        : [result.status, result.durationMs];
  }
  const projects = new Set(picked.map(({ result }) => projectLabel(result.project)));
  return {
    id: `demo-${number}`,
    name: `Your run ${number}`,
    branch: recorded?.branch ?? '',
    commit: recorded?.commit ?? '',
    message: `${countLabel(Object.keys(results).length, 'test')} in ${[...projects].join(', ')}`,
    startedAt: startedAt.toISOString(),
    durationMs: picked.reduce((sum, { result }) => sum + result.durationMs, 0),
    results,
  };
}

/** A count with its noun: `1 test`, `23 tests`. */
export function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
