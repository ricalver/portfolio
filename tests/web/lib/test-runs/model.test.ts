/**
 * Unit tests for the test run model: schema, counting, filtering and durations.
 *
 * @packageDocumentation
 */

import {
  countRun,
  failedOn,
  filterTests,
  hasFailed,
  formatDuration,
  overallStatus,
  isListed,
  readableError,
  resultsFor,
  runSchema,
  isFullRun,
  isTelephony,
  runTotals,
  timeTicks,
  withoutCode,
  type FullRun,
} from '@/lib/test-runs/model';
import { savedLive, savedRun, savedRuns } from '@/lib/test-runs/saved';
import raw from '@/lib/test-runs/saved-runs.json';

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
const detailed = savedRuns.history.flatMap(({ id }) => savedRun(id) ?? []);
const all = { status: 'all', project: 'all', query: '' } as const;

describe('test run model', () => {
  it('links every saved run to its page on GitHub', () => {
    for (const { id, url } of [...detailed, ...savedRuns.history]) {
      expect(url).toBe(`https://github.com/ricalver/portfolio/actions/runs/${id}`);
    }
  });

  it('saves no email address but the made-up ones in the tests', () => {
    // Line breaks go, so a decorator (\n@pytest.mark) isn't read as an address. An email domain ends
    // in letters, unlike the score in `one@0.2`. SIP logs use the reserved .invalid.
    const text = JSON.stringify(raw).replaceAll(String.raw`\n`, ' ');
    const domains = text.match(/(?<=[\w.+-])@(?:[\w-]+\.)+[a-z][\w-]*/gi) ?? [];
    expect(domains).not.toHaveLength(0);
    for (const domain of domains) {
      expect(domain).toMatch(/^@([\w.-]+\.)?(example(\.com)?|invalid)$/);
    }
  });

  it('has every saved report match its totals in the history, oldest first', () => {
    expect(detailed.length).toBeGreaterThan(40);
    for (const saved of detailed) {
      expect(savedRuns.history.find(({ id }) => id === saved.id)).toEqual({
        ...runTotals(saved),
        // A run whose tests all passed can still fail, as in another job.
        conclusion: expect.stringMatching(/^(success|failure)$/) as string,
      });
    }
    const times = savedRuns.history.map(({ startedAt }) => startedAt);
    expect(times).toEqual(times.toSorted());
    expect(times[0]).toMatch(/^2026-12-1[56]/);
  });

  it('has a result in each of its projects, and the code, for every saved test', () => {
    for (const saved of detailed) {
      for (const test of saved.report.tests) {
        expect(resultsFor(saved, test)).toHaveLength(test.projects.length);
        expect(saved.report.blocks[saved.report.codeOf[test.id] ?? -1]).toMatch(
          isTelephony(test) ? /^(async )?def test_/m : /\btest\(/,
        );
      }
    }
  });

  it('lets visitors pick from a full run', () => {
    expect(isFullRun(savedLive.report)).toBe(true);
    expect(isFullRun(run.report)).toBe(false);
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

  it('lists runs that ran tests or failed, but never a canceled one', () => {
    const tested = savedRuns.history.find(({ passed }) => passed > 0)!;
    const none = { ...tested, passed: 0, failed: 0, skipped: 0 };
    expect(isListed({ ...tested, conclusion: 'success' })).toBe(true);
    expect(isListed({ ...tested, conclusion: 'cancelled' })).toBe(false);
    expect(isListed({ ...none, conclusion: 'success' })).toBe(false);
    expect(isListed({ ...none, conclusion: 'skipped' })).toBe(false);
    expect(isListed({ ...none, conclusion: 'cancelled' })).toBe(false);
    expect(isListed({ ...none, conclusion: 'failure' })).toBe(true);
    expect(isListed({ ...none, conclusion: 'timed_out' })).toBe(true);
    expect(isListed({ ...none, conclusion: 'success', unread: true })).toBe(true);
  });

  it('says whether a test failed on phone, on desktop or on both', () => {
    const on = (...projects: string[]) =>
      failedOn([
        { project: 'firefox', status: 'passed', durationMs: 0 },
        ...projects.map((project) => ({ project, status: 'failed' as const, durationMs: 0 })),
      ]);
    expect(on('mobile-chrome', 'mobile-safari')).toBe('phone');
    expect(on('chromium', 'visual-desktop')).toBe('desktop');
    expect(on('webkit', 'visual-mobile')).toBe('phone and desktop');
    expect(on('api')).toBe('');
    expect(on('ivr')).toBe('');
  });

  it('calls the call log steps, and sets the place in the code apart', () => {
    const error = [
      'Error: expect(locator).toBeVisible() failed',
      ...['', 'Call log:', '  - waiting for the button', '', ''],
      ...[
        '> 40 |   await expect(button).toBeVisible();',
        '     |                        ^',
        '  41 | });',
      ],
      '    at /repo/tests/e2e/site/header.spec.ts:40:28',
    ];
    const place = error.pop()!;
    const lines = error.map((line) => (line === 'Call log:' ? 'Steps:' : line));
    expect(readableError([...error, place].join('\n'))).toBe([...lines, '', place].join('\n'));
    // Already apart, or with neither part, it stays as it is.
    expect(readableError([...lines, '', place].join('\n'))).toBe([...lines, '', place].join('\n'));
    expect(readableError('Error: boom')).toBe('Error: boom');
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
    expect(countRun(savedLive).overall.skipped).toBe(8);
    expect(filterTests(savedLive, { ...all, status: 'skipped' }).length).toBeGreaterThan(0);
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

describe('hasFailed', () => {
  const passed = { ...runTotals(run), passed: 600, failed: 0, conclusion: 'success' };

  it('is false for a run that passed', () => {
    expect(hasFailed(passed)).toBe(false);
  });

  it.each(['failure', 'timed_out', 'startup_failure'])(
    'is true for a run that ended in %s with every test passed',
    (conclusion) => {
      expect(hasFailed({ ...passed, conclusion })).toBe(true);
    },
  );

  it('is true for a run with a failed test', () => {
    expect(hasFailed({ ...passed, failed: 1 })).toBe(true);
  });
});

describe('timeTicks', () => {
  it.each([
    ['no runs', 0, [0, 1]],
    ['nine minutes', 9, [0, 3, 6, 9]],
    ['22.3 minutes', 22.3, [0, 10, 20, 30]],
    ['ten hours', 600, [0, 200, 400, 600]],
  ])('covers %s with even marks', (_name, longest, minutes) => {
    expect(timeTicks(longest * 60_000)).toEqual(minutes.map((minute) => minute * 60_000));
  });
});
