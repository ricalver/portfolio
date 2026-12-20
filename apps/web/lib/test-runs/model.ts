/**
 * Playwright test runs as the site shows them: the data shape, its schema, and the helpers
 * the test run browser uses to count, filter and format results.
 *
 * @remarks
 * Prototype: the runs come from `sample-runs.json`, which `scripts/sample-test-runs.mjs` builds
 * from the suite's real test list with made-up timings. The real version would have CI turn each
 * run's Playwright JSON report into this shape and publish it next to the HTML report and traces.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** How one test ended in one browser project. The suite never retries, so there is no "flaky". */
export const resultStatuses = ['passed', 'failed', 'skipped'] as const;

/** One of {@link resultStatuses}. */
export type ResultStatus = (typeof resultStatuses)[number];

const resultSchema = z.union([
  z.tuple([z.enum(['passed', 'skipped']), z.number().int().nonnegative()]),
  z.tuple([z.literal('failed'), z.number().int().nonnegative(), z.string()]),
]);

/** One test as the suite lists it. */
export const testSchema = z.object({
  id: z.string(),
  file: z.string(),
  line: z.number().int(),
  describe: z.string(),
  title: z.string(),
  projects: z.array(z.string()),
  tags: z.array(z.string()),
});

/** One CI run and its results, keyed by test id, then project. */
export const runSchema = z.object({
  id: z.string(),
  /** Shown instead of "Run" and the id, for runs a visitor started. */
  name: z.string().optional(),
  branch: z.string(),
  commit: z.string(),
  message: z.string(),
  startedAt: z.iso.datetime(),
  durationMs: z.number().int().nonnegative(),
  results: z.record(z.string(), z.record(z.string(), resultSchema)),
});

/** One run's totals, kept long after its detailed results are dropped. */
export const historySchema = z.object({
  id: z.string(),
  commit: z.string(),
  startedAt: z.iso.datetime(),
  durationMs: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

/** The published file: the projects, the tests, the runs that share them, and past totals. */
export const runFileSchema = z.object({
  projects: z.array(z.string()),
  tests: z.array(testSchema),
  /** Newest first. */
  runs: z.array(runSchema),
  /** Totals of past `develop` runs, oldest first. */
  history: z.array(historySchema),
});

/** A test as Playwright lists it, with the browser projects it runs in. */
export type TestCase = z.infer<typeof testSchema>;

/** One CI run: the commit it tested and each test's result per project. */
export type TestRun = z.infer<typeof runSchema>;

/** One past run's date, totals and run time. */
export type HistoryEntry = z.infer<typeof historySchema>;

/** The whole published file. */
export type RunFile = z.infer<typeof runFileSchema>;

/** One test's outcome in one project. */
export interface ProjectResult {
  /** The browser project, such as `webkit`. */
  project: string;
  /** How it ended. */
  status: ResultStatus;
  /** How long it took. */
  durationMs: number;
  /** The assertion that failed, for a failed test. */
  error?: string;
}

/** Passed, failed and skipped counts. */
export interface Counts {
  /** Tests that passed. */
  passed: number;
  /** Tests that failed. */
  failed: number;
  /** Tests that were skipped. */
  skipped: number;
  /** All of them. */
  total: number;
}

/** Human-readable names for the browser projects in `playwright.config.ts`. */
export const projectLabels: Record<string, string> = {
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
  'mobile-chrome': 'Pixel 7',
  'mobile-safari': 'iPhone 15',
  api: 'API',
};

/** The label for a project, falling back to its name. */
export function projectLabel(project: string): string {
  return projectLabels[project] ?? project;
}

/** The branch whose runs the page shows. */
export const shownBranch = 'develop';

/** How many runs the page lists; older ones are dropped. */
export const maxRuns = 3;

/** The runs to list: the newest {@link maxRuns} made against {@link shownBranch}. */
export function latestRuns(runs: readonly TestRun[]): TestRun[] {
  return runs.filter((run) => run.branch === shownBranch).slice(0, maxRuns);
}

/** What a run is called on the page. */
export function runName(run: TestRun): string {
  return run.name ?? `Run ${run.id}`;
}

/** Every result of `test` in `run`, in the order the test lists its projects. */
export function resultsFor(run: TestRun, test: TestCase): ProjectResult[] {
  const byProject = run.results[test.id] ?? {};
  return test.projects.flatMap((project) => {
    const result = byProject[project];
    if (!result) return [];
    const [status, durationMs] = result;
    return [
      result[0] === 'failed'
        ? { project, status, durationMs, error: result[2] }
        : { project, status, durationMs },
    ];
  });
}

/** The worst status among a test's results: failed beats passed beats skipped. */
export function overallStatus(results: readonly ProjectResult[]): ResultStatus {
  if (results.some((result) => result.status === 'failed')) return 'failed';
  if (results.some((result) => result.status === 'passed')) return 'passed';
  return 'skipped';
}

function emptyCounts(): Counts {
  return { passed: 0, failed: 0, skipped: 0, total: 0 };
}

/** Counts every result in a run, overall and per project. */
export function countRun(
  file: RunFile,
  run: TestRun,
): { overall: Counts; byProject: Map<string, Counts> } {
  const overall = emptyCounts();
  const byProject = new Map(file.projects.map((project) => [project, emptyCounts()]));
  for (const test of file.tests) {
    for (const result of resultsFor(run, test)) {
      const counts = byProject.get(result.project);
      for (const target of counts ? [overall, counts] : [overall]) {
        target[result.status] += 1;
        target.total += 1;
      }
    }
  }
  return { overall, byProject };
}

/** What the visitor narrowed the list to. */
export interface TestFilter {
  /** Only tests whose overall status, or status in {@link TestFilter.project}, is this. */
  status: ResultStatus | 'all';
  /** Only tests that run in this project; `all` for every project. */
  project: string;
  /** Words to find in the file, describe block or title, case ignored. */
  query: string;
}

/** The tests that match `filter`, failed ones first, then in file order. */
export function filterTests(file: RunFile, run: TestRun, filter: TestFilter): TestCase[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = file.tests.filter((test) => {
    const all = resultsFor(run, test);
    const results =
      filter.project === 'all' ? all : all.filter((result) => result.project === filter.project);
    if (results.length === 0) return false;
    if (filter.status !== 'all' && overallStatus(results) !== filter.status) return false;
    const haystack = `${test.file} ${test.describe} ${test.title}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  const failedFirst = (test: TestCase) =>
    overallStatus(resultsFor(run, test)) === 'failed' ? 0 : 1;
  return matches.sort((a, b) => failedFirst(a) - failedFirst(b));
}

/** A duration as people say it: `850 ms`, `4.2 s`, `6 min 48 s`. */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

// One fixed zone, so the server and the browser render the same text.
const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** A time as the page shows it: `Dec 19, 2026, 10:51 PM UTC`. */
export function formatDateTime(iso: string): string {
  return `${dateTimeFormat.format(new Date(iso))} UTC`;
}

/** A day short enough for a chart axis: `Dec 19`. */
export function formatDay(iso: string): string {
  return dayFormat.format(new Date(iso));
}
