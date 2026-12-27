// @vitest-environment node
/**
 * Unit tests for the scripts that make the results the `/tests` page reads.
 *
 * @packageDocumentation
 */

interface SmallReport {
  commit: string;
  startedAt: string;
  durationMs: number;
  projects: string[];
  tests: { id: string }[];
  results: Record<string, unknown>;
  blocks: string[];
  codeOf: Record<string, number>;
  logs?: Record<string, string>;
  branch?: string;
}

const script = async <T>(name: string) =>
  (await import(new URL(`../../../scripts/lib/${name}`, import.meta.url).href)) as T;

const report = (id: string, change: Partial<SmallReport> = {}): SmallReport => ({
  ...{ commit: 'abc1234', startedAt: '2027-01-01T00:00:10.000Z', durationMs: 5 },
  ...{ projects: ['chromium'], tests: [{ id }], results: { [id]: { chromium: ['passed', 5] } } },
  ...{ blocks: [`code of ${id}`], codeOf: { [id]: 0 } },
  ...change,
});

describe('joinReports', () => {
  it('joins the results of two jobs, and each test keeps its own code', async () => {
    const { joinReports } = await script<{ joinReports: (all: SmallReport[]) => SmallReport }>(
      'join-reports.mjs',
    );
    const joined = joinReports([
      report('a'),
      report('b', {
        ...{ projects: ['ivr'], startedAt: '2027-01-01T00:00:00.000Z', branch: 'main' },
        ...{ logs: { b: 'INVITE' }, blocks: ['unused', 'code of b'], codeOf: { b: 1 } },
      }),
    ]);
    expect(joined).toMatchObject({
      ...{ startedAt: '2027-01-01T00:00:00.000Z', durationMs: 10, branch: 'main' },
      ...{ projects: ['chromium', 'ivr'], logs: { b: 'INVITE' } },
    });
    expect(joined.blocks[joined.codeOf.a!]).toBe('code of a');
    expect(joined.blocks[joined.codeOf.b!]).toBe('code of b');
  });
});

describe('shortenLog', () => {
  it('keeps the start and the end of a long log, and says how much is gone', async () => {
    const { maxLog, shortenLog } = await script<{
      maxLog: number;
      shortenLog: (log: string) => string;
    }>('shorten-log.mjs');
    const lines = Array.from({ length: 4000 }, (_, index) => `line ${index}`);
    const short = shortenLog(lines.join('\n'));
    expect(short.length).toBeLessThanOrEqual(maxLog);
    expect(short.startsWith('line 0\nline 1\n')).toBe(true);
    expect(short.endsWith('\nline 3999')).toBe(true);
    const gone = Number(/\[… (\d+) lines left out …\]/.exec(short)?.[1]);
    expect(short.match(/^line \d+$/gm)).toHaveLength(lines.length - gone);
    expect(shortenLog('a\nb')).toBe('a\nb');
  });

  it('cuts inside a line that has no break to cut at', async () => {
    const { maxLog, shortenLog } = await script<{
      maxLog: number;
      shortenLog: (log: string) => string;
    }>('shorten-log.mjs');
    const short = shortenLog(`start${'x'.repeat(maxLog + 1000)}end`);
    expect(short.length).toBeLessThanOrEqual(maxLog);
    expect(short).toMatch(/^start[^]*part of a line left out[^]*end$/);
  });
});
