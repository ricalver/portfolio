/**
 * Unit tests for the test run model: schema, counting, filtering and durations.
 *
 * @packageDocumentation
 */

import {
  countRun,
  filterTests,
  formatDuration,
  overallStatus,
  resultsFor,
  runSchema,
  runTotals,
  withoutCode,
  type FullRun,
} from './model';
import { savedRuns } from './saved';

/** Two tests in two projects, one failing in WebKit. */
const run: FullRun = {
  id: '1',
  name: 'Run 1',
  branch: 'develop',
  report: {
    commit: 'abc1234',
    startedAt: '2026-12-17T09:42:00Z',
    durationMs: 1000,
    projects: ['chromium', 'webkit'],
    tests: [
      {
        id: 'a',
        file: 'site/header.spec.ts',
        line: 10,
        describe: 'header',
        title: 'favicon present',
        projects: ['chromium', 'webkit'],
        tags: [],
      },
      {
        id: 'b',
        file: 'contact/form.spec.ts',
        line: 20,
        describe: 'contact form @smoke',
        title: 'a valid message is accepted',
        projects: ['chromium', 'webkit'],
        tags: ['@smoke'],
      },
    ],
    results: {
      a: { chromium: ['passed', 100], webkit: ['skipped', 0] },
      b: { chromium: ['passed', 200], webkit: ['failed', 900, 'Error: boom'] },
    },
    blocks: ["test('favicon present', …);"],
    codeOf: { a: 0, b: 0 },
  },
};
const all = { status: 'all', project: 'all', query: '' } as const;

describe('test run model', () => {
  it('links every saved run to its page on GitHub', () => {
    for (const { id, url } of [...savedRuns.runs, ...savedRuns.history]) {
      expect(url).toBe(`https://github.com/ricalver/portfolio/actions/runs/${id}`);
    }
  });

  it('saves no email address but the made-up ones in the tests', () => {
    const addresses = JSON.stringify(savedRuns).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
    for (const address of addresses) expect(address).toMatch(/[@.]example(\.com)?$/);
  });

  it('has the saved runs and their totals in the saved history, oldest first', () => {
    expect(savedRuns.runs).toHaveLength(3);
    for (const saved of savedRuns.runs) {
      expect(savedRuns.history.find(({ id }) => id === saved.id)).toEqual(runTotals(saved));
    }
    const times = savedRuns.history.map(({ startedAt }) => startedAt);
    expect(times).toEqual(times.toSorted());
    expect(times[0]).toMatch(/^2026-12-1[56]/);
  });

  it('has a result in each of its projects, and the code, for every saved test', () => {
    for (const saved of savedRuns.runs) {
      for (const test of saved.report.tests) {
        expect(resultsFor(saved, test)).toHaveLength(test.projects.length);
        expect(saved.report.blocks[saved.report.codeOf[test.id] ?? -1]).toMatch(/\btest\(/);
      }
    }
  });

  it('leaves out the code for the page', () => {
    const light = withoutCode(run);
    expect(light.report).not.toHaveProperty('blocks');
    expect(light.report).not.toHaveProperty('codeOf');
    expect(runTotals(light)).toEqual(runTotals(run));
  });

  it('rejects a failed result with no error message', () => {
    const bad = structuredClone(run) as unknown as {
      report: { results: { b: { webkit: unknown[] } } };
    };
    bad.report.results.b.webkit = ['failed', 900];
    expect(runSchema.safeParse(bad).success).toBe(false);
  });

  it('keeps the error with a failed result', () => {
    const [, webkit] = resultsFor(run, run.report.tests[1]!);
    expect(webkit).toEqual({
      project: 'webkit',
      status: 'failed',
      durationMs: 900,
      error: 'Error: boom',
    });
  });

  it('ranks failed over passed over skipped', () => {
    const result = (status: 'passed' | 'failed' | 'skipped') => ({
      project: 'x',
      status,
      durationMs: 0,
    });
    expect(overallStatus([result('passed'), result('failed')])).toBe('failed');
    expect(overallStatus([result('skipped'), result('passed')])).toBe('passed');
    expect(overallStatus([result('skipped')])).toBe('skipped');
  });

  it('counts every result, overall and per project', () => {
    const { overall, byProject } = countRun(run);
    expect(overall).toEqual({ passed: 2, failed: 1, skipped: 1, total: 4 });
    expect(byProject.get('webkit')).toEqual({ passed: 0, failed: 1, skipped: 1, total: 2 });
  });

  it('lists failed tests first', () => {
    expect(filterTests(run, all).map((test) => test.id)).toEqual(['b', 'a']);
  });

  it('filters by status within one project', () => {
    const chromiumFailed = filterTests(run, {
      ...all,
      project: 'chromium',
      status: 'failed',
    });
    expect(chromiumFailed).toEqual([]);
    const webkitSkipped = filterTests(run, { ...all, project: 'webkit', status: 'skipped' });
    expect(webkitSkipped.map((test) => test.id)).toEqual(['a']);
  });

  it('finds tests skipped in some browsers and passed in others', () => {
    const skipped = filterTests(run, { ...all, status: 'skipped' });
    expect(skipped.map((test) => test.id)).toEqual(['a']);
    const [saved] = savedRuns.runs;
    expect(countRun(saved!).overall.skipped).toBe(8);
    expect(filterTests(saved!, { ...all, status: 'skipped' }).length).toBeGreaterThan(0);
  });

  it('finds every word of the query in the file, describe block or title, case ignored', () => {
    expect(filterTests(run, { ...all, query: '@SMOKE valid' }).map((t) => t.id)).toEqual(['b']);
    expect(filterTests(run, { ...all, query: 'header.spec' }).map((t) => t.id)).toEqual(['a']);
    expect(filterTests(run, { ...all, query: 'header nothing' })).toEqual([]);
  });

  it.each([
    [850, '850 ms'],
    [4200, '4.2 s'],
    [408_000, '6 min 48 s'],
    [120_000, '2 min'],
    [119_600, '2 min'],
  ])('formats %i ms as %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
