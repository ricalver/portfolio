/**
 * Playwright test runs as the site shows them: the data shape, its schema, and the helpers
 * the `/tests` page uses to count, filter and format results. Safe to use in the browser.
 *
 * @remarks
 * `scripts/lib/test-report.mjs` builds each report from Playwright's own HTML report.
 *
 * @packageDocumentation
 */

import { z } from '@/lib/zod';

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

/** What one run tested and how it went, as the `test-results` artifact holds it. */
export const reportSchema = z.object({
  commit: z.string(),
  /** The branch it tested, when that is not the one GitHub lists the run under. */
  branch: z.string().optional(),
  startedAt: z.iso.datetime(),
  durationMs: z.number().int().nonnegative(),
  /** The browser projects that ran, in the suite's order. */
  projects: z.array(z.string()),
  tests: z.array(testSchema),
  /** Results by test id, then project. */
  results: z.record(z.string(), z.record(z.string(), resultSchema)),
  /** The tests' code. Tests written in a loop share a block. */
  blocks: z.array(z.string()),
  /** Which of `blocks` each test is, by test id. */
  codeOf: z.record(z.string(), z.number().int()),
  /** The SIP and IVR log of each test that places a call, by test id. */
  logs: z.record(z.string(), z.string()).optional(),
});

/** A run on GitHub with its full report. */
export const runSchema = z.object({
  /** GitHub's id for the run. */
  id: z.string(),
  /** What the page calls it, such as `Run 68`. */
  name: z.string(),
  /** Its page on GitHub. A simulated run has none. */
  url: z.url().optional(),
  /** The branch it tested. */
  branch: z.string(),
  report: reportSchema,
});

/** One finished run on GitHub, with its totals, which outlive its detailed results. */
export const historySchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.url().optional(),
  branch: z.string(),
  commit: z.string(),
  /** When GitHub created the run. */
  startedAt: z.iso.datetime(),
  /** How the whole run ended, in GitHub's words, such as `success`, `failure` or `cancelled`. */
  conclusion: z.string(),
  /** How long its tests took. A run that ran none has no time and no counts. */
  durationMs: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  /** Whether each test's result is known, not only the totals. */
  detailed: z.boolean(),
  /** Set while the server knows the run but has not read its results yet. */
  unread: z.boolean().optional(),
});

/** The runs saved in the repo, `saved-runs.json`. */
export const savedRunsSchema = z.object({
  /** Id of the newest full run of a commit on `main`, whose tests visitors pick from. */
  live: z.string(),
  /** When GitHub was asked for its runs. Every run that had finished by then is in `history`. */
  checkedAt: z.iso.datetime(),
  /** Every finished run of CI on any branch, and of visitors, oldest first. */
  history: z.array(historySchema.omit({ detailed: true, unread: true })),
  /** What each run's report adds to its totals, by run id. */
  reports: z.record(
    z.string(),
    z.object({
      projects: z.array(z.string()),
      /** Each test as an index into `tests`, one into `blocks`, and its result by project. */
      tests: z.array(
        z.tuple([z.number().int(), z.number().int(), z.record(z.string(), resultSchema)]),
      ),
      logs: z.record(z.string(), z.string()).optional(),
    }),
  ),
  /** Every version of every test in `reports`, once. */
  tests: z.array(testSchema),
  /** Their code, once. */
  blocks: z.array(z.string()),
});

/** A test as Playwright lists it, with the browser projects it runs in. */
export type TestCase = z.infer<typeof testSchema>;

/** A run's full report, code included. */
export type Report = z.infer<typeof reportSchema>;

/** A run with its full report. */
export type FullRun = z.infer<typeof runSchema>;

/** A run as the page holds it: without code and logs, which are fetched when a test is opened. */
export type TestRun = Omit<FullRun, 'report'> & {
  report: Omit<Report, 'blocks' | 'codeOf' | 'logs'>;
};

/** One past run's date, outcome, totals and run time. */
export type HistoryEntry = z.infer<typeof historySchema>;

/** One step of a run's job on GitHub. */
export interface RunStep {
  /** What GitHub calls it, such as `Build the site`. */
  name: string;
  /** Where it is. */
  state: 'waiting' | 'running' | 'passed' | 'failed' | 'skipped';
}

/** How far a run has got, as `GET /api/test-runs/[id]` answers. */
export interface RunProgress {
  /** `failed` means the run ended with no results to show; failed tests still count as `done`. */
  status: 'queued' | 'running' | 'done' | 'failed';
  /** The job's steps so far. */
  steps: RunStep[];
  /** When a run started here ended, results or not. */
  endedAt?: string;
  /** The run and its report, once it is done. */
  run?: FullRun;
}

/**
 * Who runs the tests: GitHub Actions, a stand-in that replays a saved run (local servers and
 * tests), or nobody (a production server with no token).
 */
export type RunnerMode = 'github' | 'simulated' | 'off';

/** What the page needs to know about starting runs on this server. */
export interface Runner {
  /** Who runs the tests. */
  mode: RunnerMode;
  /** The branch visitors' runs test. */
  branch: string;
  /** How long one visitor waits after their run ends before the next, in seconds. */
  waitSeconds: number;
}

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
  ivr: 'IVR',
  'visual-desktop': 'Visual, desktop',
  'visual-mobile': 'Visual, phone',
};

/** The label for a project, falling back to its name. */
export function projectLabel(project: string): string {
  return projectLabels[project] ?? project;
}

/** The project of the telephony tests, which pytest runs against the IVR, without a browser. */
export const ivrProject = 'ivr';

/** Whether a test is a telephony test. */
export function isTelephony({ projects }: Pick<TestCase, 'projects'>): boolean {
  return projects.includes(ivrProject);
}

/** The branch visitors' runs test: the one the live site is built from. */
export const testedBranch = 'main';

/**
 * Whether a run was of the whole suite. Pull requests leave out WebKit, and visitors cannot pick
 * the visual tests.
 */
export function isFullRun({ projects }: Pick<Report, 'projects'>): boolean {
  return projects.includes('webkit') && projects.includes('visual-desktop');
}

/** The run without its tests' code and logs. */
export function withoutCode({ report, ...about }: FullRun): TestRun {
  const { commit, startedAt, durationMs, projects, tests, results } = report;
  return { ...about, report: { commit, startedAt, durationMs, projects, tests, results } };
}

/** Every result of `test` in `run`, in the order the test lists its projects. */
export function resultsFor(run: TestRun, test: TestCase): ProjectResult[] {
  const byProject = run.report.results[test.id] ?? {};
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
export function countRun(run: TestRun): { overall: Counts; byProject: Map<string, Counts> } {
  const overall = emptyCounts();
  const byProject = new Map(run.report.projects.map((project) => [project, emptyCounts()]));
  for (const test of run.report.tests) {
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

/** A run's totals, as the history chart and the list of runs show them. */
export function runTotals(run: TestRun): HistoryEntry {
  const { passed, failed, skipped } = countRun(run).overall;
  const conclusion = failed ? 'failure' : 'success';
  const { id, name, url, branch } = run;
  const { commit, startedAt, durationMs } = run.report;
  const about = { id, name, url, branch, commit, startedAt, conclusion, durationMs };
  return { ...about, passed, failed, skipped, detailed: true };
}

/** Whether a run has test results. Those that only linted, or were canceled, have none. */
export function hasResults({ passed, failed, skipped }: HistoryEntry): boolean {
  return passed + failed + skipped > 0;
}

/** Steps for a chart's time axis, in minutes, that read as round numbers. */
const minuteSteps = [1, 2, 3, 5, 10, 15, 20, 30, 60];

/**
 * The marks for a chart's time axis, evenly spaced from 0 to just past the longest run.
 *
 * @param longestMs - The longest run, in milliseconds.
 * @returns At most four marks, so that none is left out on a low chart, in milliseconds.
 */
export function timeTicks(longestMs: number): number[] {
  const minutes = Math.max(1, longestMs / 60_000);
  const step = minuteSteps.find((size) => minutes / size <= 3) ?? Math.ceil(minutes / 3);
  const count = Math.ceil(minutes / step);
  return Array.from({ length: count + 1 }, (_, index) => index * step * 60_000);
}

const failedConclusions = ['failure', 'timed_out', 'startup_failure'];

/**
 * Whether a run failed: a test did, or the run itself ended badly, such as in its build. The
 * second kind can have every test passed.
 */
export function hasFailed(run: HistoryEntry): boolean {
  return run.failed > 0 || failedConclusions.includes(run.conclusion);
}

/**
 * Whether the page lists a run: any that ran tests or failed, but none that was canceled. One whose
 * results are not read yet is listed until they are.
 */
export function isListed(run: HistoryEntry): boolean {
  if (run.conclusion === 'cancelled') return false;
  return hasResults(run) || Boolean(run.unread) || hasFailed(run);
}

const conclusionWords: Record<string, string> = {
  success: 'Passed',
  failure: 'Failed',
  cancelled: 'Canceled',
  skipped: 'Skipped',
  timed_out: 'Timed out',
};

/** How a run ended, as the page says it: `Passed`, `Canceled`. */
export function conclusionLabel(conclusion: string): string {
  return conclusionWords[conclusion] ?? conclusion.replaceAll('_', ' ');
}

const phoneProjects = ['mobile-chrome', 'mobile-safari', 'visual-mobile'];
const projectsWithoutScreen = ['api', ivrProject];

/**
 * Where a test failed: `phone`, `desktop`, `phone and desktop`, or empty for a test that has no
 * screen, such as one of the API.
 */
export function failedOn(results: readonly ProjectResult[]): string {
  const projects = results
    .filter(
      ({ status, project }) => status === 'failed' && !projectsWithoutScreen.includes(project),
    )
    .map(({ project }) => project);
  const onPhone = projects.some((project) => phoneProjects.includes(project));
  const onDesktop = projects.some((project) => !phoneProjects.includes(project));
  return [onPhone && 'phone', onDesktop && 'desktop'].filter(Boolean).join(' and ');
}

/**
 * A test's error as the page shows it. Playwright's "Call log" lists what it tried, not a phone
 * call, so it reads "Steps" next to the logs of real calls. The place in the code that follows the
 * quoted lines gets a blank line above it.
 */
export function readableError(error: string): string {
  return error
    .replace(/^Call log:$/m, 'Steps:')
    .replace(/^([ \t>]*\d* *\|.*)\n([ \t]+at )/m, '$1\n\n$2');
}

/** What the visitor narrowed the list to. */
export interface TestFilter {
  /** Only tests that ended this way in {@link TestFilter.project}, or in any project. */
  status: ResultStatus | 'all';
  /** Only tests that run in this project; `all` for every project. */
  project: string;
  /** Words to find in the file, describe block or title, case ignored. */
  query: string;
}

/** The tests that match `filter`, failed ones first, then in file order. */
export function filterTests(run: TestRun, filter: TestFilter): TestCase[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = run.report.tests.filter((test) => {
    const all = resultsFor(run, test);
    const results =
      filter.project === 'all' ? all : all.filter((result) => result.project === filter.project);
    if (results.length === 0) return false;
    if (filter.status !== 'all' && !results.some(({ status }) => status === filter.status)) {
      return false;
    }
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

/** A count with its noun: `1 test`, `23 tests`. */
export function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
