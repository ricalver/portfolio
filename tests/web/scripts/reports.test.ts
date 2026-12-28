// @vitest-environment node
/**
 * Unit tests for the scripts that make the results the `/tests` page reads.
 *
 * @packageDocumentation
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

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

/**
 * Made-up values of every kind that must not reach the public results. They are put together here,
 * so that no secret scanner takes them for real ones.
 */
const secrets = {
  ipv4: '203.0.113.7',
  ipv6: '2001:db8::1',
  callToken: ['eyJhbGciOi', 'eyJjYWxsIjoi', 'c2lnbmF0dXJl'].join('.'),
  digest: '5f2c9e1b7a',
  icePassword: 'made-up-ice-password',
  password: 'made-up-password',
  awsKey: ['AKIA', 'IOSFODNN7EXAMPLE'].join(''),
  email: 'someone@example.com',
};

const leakyLog = [
  'INVITE sip:ivr@rcalvert.dev SIP/2.0',
  `Via: SIP/2.0/WSS 7a3k2.invalid;received=${secrets.ipv4}`,
  `Route: <sip:rcalvert.dev;transport=ws?token=${secrets.callToken}>`,
  `Authorization: Digest username="tester", response="${secrets.digest}"`,
  '',
  `c=IN IP6 ${secrets.ipv6}`,
  `a=ice-pwd:${secrets.icePassword}`,
].join('\r\n');

const leakyError = [
  `AssertionError: ${secrets.ipv4} refused password='${secrets.password}'`,
  `Bearer ${secrets.callToken}`,
  `${secrets.awsKey} ${secrets.email} ${secrets.ipv6}`,
].join('\n');

const expectNoSecrets = (text: string) => {
  for (const [kind, value] of Object.entries(secrets)) {
    expect(text.includes(value), `the results hold the ${kind}`).toBe(false);
  }
};

describe('the public results', () => {
  it('hold no address or credential from a telephony log or error', () => {
    const checkout = mkdtempSync(join(tmpdir(), 'telephony-report-'));
    try {
      const git = (...args: string[]) => execFileSync('git', args, { cwd: checkout });
      git('init', '--quiet');
      const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
      git(...who, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '-m', 'x');
      const results = join(checkout, 'tests/telephony/results');
      mkdirSync(results, { recursive: true });
      const failed = report('call', {
        projects: ['ivr'],
        results: { call: { ivr: ['failed', 5, leakyError] } },
        logs: { call: leakyLog },
      });
      writeFileSync(join(results, 'sip.json'), JSON.stringify(failed));

      const path = fileURLToPath(new URL('../../../scripts/telephony-report.mjs', import.meta.url));
      const printed = execFileSync(process.execPath, [path, checkout], { encoding: 'utf8' });

      const written = readFileSync(join(checkout, 'telephony-results.json'), 'utf8');
      expectNoSecrets(written);
      expectNoSecrets(printed);
      // Still a log and an error, only without those values.
      const { logs, results: kept } = JSON.parse(written) as SmallReport;
      expect(logs?.call).toContain('INVITE sip:ivr@rcalvert.dev SIP/2.0');
      expect(JSON.stringify(kept)).toContain('AssertionError: [IPv4] refused');
    } finally {
      rmSync(checkout, { recursive: true, force: true });
    }
  });

  it('hold no address or credential from a Playwright error', async () => {
    const { testReport } = await script<{
      testReport: (
        htmls: string[],
        options: { commit: string; readSpec: () => string },
      ) => SmallReport;
    }>('test-report.mjs');
    const test = { testId: 't', title: 'fails', path: [], projectName: 'chromium', duration: 5 };
    const files = {
      'report.json': {
        ...{ startTime: 0, duration: 5 },
        files: [
          {
            ...{ fileName: 'a.spec.ts', fileId: 'a' },
            tests: [{ ...test, outcome: 'unexpected', location: { line: 1 } }],
          },
        ],
      },
      'a.json': { tests: [{ testId: 't', results: [{ errors: [{ message: leakyError }] }] }] },
    };
    const zip = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, content]) => [name, strToU8(JSON.stringify(content))]),
      ),
    );
    const html = `data:application/zip;base64,${Buffer.from(zip).toString('base64')}`;
    const written = JSON.stringify(
      testReport([html], { commit: 'abc1234', readSpec: () => "test('fails', () => {});" }),
    );
    expectNoSecrets(written);
    expect(written).toContain('AssertionError: [IPv4] refused');
  });
});
