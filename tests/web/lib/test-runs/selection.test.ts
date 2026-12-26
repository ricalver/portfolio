/**
 * Unit tests for what a visitor can pick and what their picks run.
 *
 * @packageDocumentation
 */

import { savedRuns } from '@/lib/test-runs/saved';
import {
  callTest,
  runWithCalls,
  slowTest,
  unitTest,
} from '@portfolio/web-tests/fixtures/telephony-run';
import {
  browserProjects,
  ivrTests,
  planRun,
  runnableTests,
  smokeTests,
  starterSelection,
} from '@/lib/test-runs/selection';

const latest = savedRuns.live;
const tests = runnableTests(latest);
const apiTests = new Set(tests.filter((test) => test.file.startsWith('api/')).map(({ id }) => id));

describe('test selection', () => {
  it('offers browsers only, and no visual tests', () => {
    expect(browserProjects(latest)).toEqual([
      'chromium',
      'firefox',
      'webkit',
      'mobile-chrome',
      'mobile-safari',
    ]);
    expect(tests.length).toBeGreaterThan(100);
    for (const test of tests) expect(test.file).not.toMatch(/^visual/);
  });

  it('starts with a few tests in Chromium', () => {
    const plan = planRun(latest, starterSelection(latest));
    expect(plan.projects).toEqual(['chromium']);
    expect(plan.count).toBeGreaterThan(1);
    expect(plan.count).toBeLessThan(10);
  });

  it('runs API tests once in the API project, with any browsers or none picked', () => {
    expect(apiTests.size).toBeGreaterThan(0);
    for (const projects of [new Set<string>(), new Set(['webkit', 'firefox'])]) {
      const plan = planRun(latest, { testIds: apiTests, projects });
      expect(plan.projects).toEqual(['api']);
      expect(plan.count).toBe(apiTests.size);
    }
  });

  it('counts a browser test once per picked browser', () => {
    const { testIds } = starterSelection(latest);
    const plan = planRun(latest, { testIds, projects: new Set(['webkit', 'chromium']) });
    expect(plan.projects).toEqual(['chromium', 'webkit']);
    expect(plan.count).toBe(testIds.size * 2);
  });

  it('runs nothing when browser tests have no browser', () => {
    const { testIds } = starterSelection(latest);
    expect(planRun(latest, { testIds, projects: new Set() })).toEqual({
      tests: [],
      projects: [],
      count: 0,
    });
  });

  it('leaves out unknown tests and projects, and projects visitors cannot pick', () => {
    const visual = latest.report.tests.filter((test) => test.file.startsWith('visual/'));
    const testIds = new Set(['nope', ...visual.map(({ id }) => id)]);
    const projects = new Set(['visual-desktop', '--config=evil']);
    expect(planRun(latest, { testIds, projects }).count).toBe(0);
  });

  it('finds the smoke tests', () => {
    const smoke = smokeTests(tests);
    expect(smoke.length).toBeGreaterThan(0);
    for (const test of smoke) expect(`${test.describe} ${test.title}`).toContain('@smoke');
  });
});

describe('telephony tests', () => {
  it('need no browser, and leave out those that wait minutes for a limit', () => {
    expect(browserProjects(runWithCalls)).not.toContain('ivr');
    expect(ivrTests(runnableTests(runWithCalls))).toEqual([callTest, unitTest]);
    const plan = planRun(runWithCalls, {
      testIds: new Set([callTest.id, unitTest.id, slowTest.id]),
      projects: new Set(),
    });
    expect(plan).toEqual({ tests: [callTest, unitTest], projects: ['ivr'], count: 2 });
  });
});
