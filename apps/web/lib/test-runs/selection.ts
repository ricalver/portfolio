/**
 * What a visitor can pick for a run on `/tests`, and what their picks mean. The page and the
 * server share these rules, so the server never runs anything the page could not have asked for.
 *
 * @packageDocumentation
 */

import { isTelephony, ivrProject, type TestCase, type TestRun } from './model';

/** The tests and browsers picked for a run. */
export interface Selection {
  /** Ids of the picked tests. */
  testIds: ReadonlySet<string>;
  /** Names of the picked browser projects, such as `webkit`. */
  projects: ReadonlySet<string>;
}

/** The projects that need no browser, so they are never picked: their tests just use them. */
const withoutBrowser: readonly string[] = ['api', ivrProject];

/** Visual tests compare screenshots from one fixed setup, so visitors cannot run them. */
const isVisual = (project: string) => project.startsWith('visual');

/** The browsers a visitor can pick: those in the newest full run of `main`. */
export function browserProjects(latest: TestRun): string[] {
  return latest.report.projects.filter(
    (project) => !withoutBrowser.includes(project) && !isVisual(project),
  );
}

/**
 * The tests a visitor can pick: those in the newest full run of `main`, but not visual ones, nor
 * telephony tests that wait minutes for a limit.
 */
export function runnableTests(latest: TestRun): TestCase[] {
  return latest.report.tests.filter(
    (test) => !test.projects.every(isVisual) && !(isTelephony(test) && test.tags.includes('@slow')),
  );
}

/** Spec files picked before the visitor changes anything: short ones, easy to read. */
export const starterFiles: readonly string[] = ['site/call-flow.spec.ts', 'site/photo.spec.ts'];

/** The few tests in {@link starterFiles}, in Chromium. */
export function starterSelection(latest: TestRun): Selection {
  const starters = runnableTests(latest).filter((test) => starterFiles.includes(test.file));
  return { testIds: new Set(starters.map((test) => test.id)), projects: new Set(['chromium']) };
}

/** The tests tagged `@smoke`. */
export function smokeTests(tests: readonly TestCase[]): TestCase[] {
  return tests.filter((test) => test.tags.includes('@smoke'));
}

/** The telephony tests: calls to the IVR, and tests of what handles them. */
export function ivrTests(tests: readonly TestCase[]): TestCase[] {
  return tests.filter(isTelephony);
}

/** What a selection runs. */
export interface Plan {
  /** The picked tests that run in at least one of `projects`. */
  tests: TestCase[];
  /** The Playwright projects to run, API and IVR included when their tests are picked. */
  projects: string[];
  /** How many results to expect: a test counts once for each project it runs in. */
  count: number;
}

/** Works out what a selection runs. Unknown tests and projects are left out. */
export function planRun(latest: TestRun, selection: Selection): Plan {
  const allowed = new Set(browserProjects(latest).filter((name) => selection.projects.has(name)));
  for (const project of withoutBrowser) allowed.add(project);
  const projectsOf = (test: TestCase) => test.projects.filter((project) => allowed.has(project));
  const tests = runnableTests(latest).filter(
    (test) => selection.testIds.has(test.id) && projectsOf(test).length > 0,
  );
  const used = new Set(tests.flatMap(projectsOf));
  return {
    tests,
    projects: latest.report.projects.filter((project) => used.has(project)),
    count: tests.reduce((sum, test) => sum + projectsOf(test).length, 0),
  };
}
