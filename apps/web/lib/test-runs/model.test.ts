/**
 * Unit tests for the test run model: schema, counting, filtering and durations.
 *
 * @packageDocumentation
 */

import {
  countRun,
  filterTests,
  formatDuration,
  latestRuns,
  overallStatus,
  resultsFor,
  runFileSchema,
  type RunFile,
} from './model';
import { sampleRuns } from './sample';

/** Two tests in two projects, one failing in WebKit. */
const file: RunFile = {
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
  runs: [
    {
      id: '1',
      branch: 'main',
      commit: 'abc1234',
      message: 'test',
      startedAt: '2026-12-17T09:42:00Z',
      durationMs: 1000,
      results: {
        a: { chromium: ['passed', 100], webkit: ['skipped', 0] },
        b: { chromium: ['passed', 200], webkit: ['failed', 900, 'Error: boom'] },
      },
    },
  ],
  history: [],
};
const run = file.runs[0]!;
const all = { status: 'all', project: 'all', query: '' } as const;

describe('test run model', () => {
  it('lists the newest three runs against develop', () => {
    const runs = ['develop', 'feature/x', 'develop', 'develop', 'develop'].map((branch, index) => ({
      ...run,
      id: String(index),
      branch,
    }));
    expect(latestRuns(runs).map(({ id }) => id)).toEqual(['0', '2', '3']);
  });

  it('ends the sample history with the listed runs and their totals', () => {
    const listed = latestRuns(sampleRuns.runs);
    expect(listed).toHaveLength(3);
    for (const [index, listedRun] of listed.entries()) {
      const { passed, failed, skipped } = countRun(sampleRuns, listedRun).overall;
      const { id, durationMs } = listedRun;
      expect(sampleRuns.history.at(-1 - index)).toMatchObject({
        id,
        durationMs,
        passed,
        failed,
        skipped,
      });
    }
  });

  it('accepts the sample file and every test has a result in each of its projects', () => {
    expect(sampleRuns.runs.length).toBeGreaterThan(0);
    for (const sample of sampleRuns.runs) {
      for (const test of sampleRuns.tests) {
        expect(resultsFor(sample, test)).toHaveLength(test.projects.length);
      }
    }
  });

  it('rejects a failed result with no error message', () => {
    const bad = structuredClone(file) as unknown as {
      runs: [{ results: { b: { webkit: unknown[] } } }];
    };
    bad.runs[0].results.b.webkit = ['failed', 900];
    expect(runFileSchema.safeParse(bad).success).toBe(false);
  });

  it('keeps the error with a failed result', () => {
    const [, webkit] = resultsFor(run, file.tests[1]!);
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
    const { overall, byProject } = countRun(file, run);
    expect(overall).toEqual({ passed: 2, failed: 1, skipped: 1, total: 4 });
    expect(byProject.get('webkit')).toEqual({ passed: 0, failed: 1, skipped: 1, total: 2 });
  });

  it('lists failed tests first', () => {
    expect(filterTests(file, run, all).map((test) => test.id)).toEqual(['b', 'a']);
  });

  it('filters by status within one project', () => {
    const chromiumFailed = filterTests(file, run, {
      ...all,
      project: 'chromium',
      status: 'failed',
    });
    expect(chromiumFailed).toEqual([]);
    const webkitSkipped = filterTests(file, run, { ...all, project: 'webkit', status: 'skipped' });
    expect(webkitSkipped.map((test) => test.id)).toEqual(['a']);
  });

  it('finds every word of the query in the file, describe block or title, case ignored', () => {
    expect(filterTests(file, run, { ...all, query: '@SMOKE valid' }).map((t) => t.id)).toEqual([
      'b',
    ]);
    expect(filterTests(file, run, { ...all, query: 'header.spec' }).map((t) => t.id)).toEqual([
      'a',
    ]);
    expect(filterTests(file, run, { ...all, query: 'header nothing' })).toEqual([]);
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
