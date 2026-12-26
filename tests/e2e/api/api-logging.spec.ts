/**
 * Tests for the API test logger (`fixtures/api-logging.ts`): what it prints, what it writes
 * to disk, how the files roll over, and that logging never changes what a test sees.
 *
 * These run with no browser, in the `api` project. File tests write into the test's own
 * output folder, which Playwright empties before each run.
 *
 * @packageDocumentation
 */

import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  HttpLogger,
  RotatingFile,
  loadLogConfig,
  withLogging,
} from '@portfolio/e2e/fixtures/api-logging';
import type { HttpExchange, LogConfig } from '@portfolio/e2e/fixtures/api-logging';

/** Settings for a test: console as given, files in `dir` when one is passed. */
function config(
  level: LogConfig['console']['level'],
  dir?: string,
  style: LogConfig['console']['style'] = 'table',
): LogConfig {
  return {
    console: { level, style, maxBodyChars: 20 },
    file: { enabled: dir !== undefined, dir: dir ?? 'unused', maxSizeKb: 1, maxFiles: 3 },
    redactHeaders: ['authorization', 'set-cookie'],
  };
}

const exchange: HttpExchange = {
  time: '2026-12-16T12:00:00.000Z',
  test: 'api › example',
  request: {
    method: 'POST',
    url: 'http://127.0.0.1:3100/api/contact',
    headers: { 'content-type': 'application/json', authorization: 'Bearer secret' },
    body: '{"name":"Jane Smith","message":"A body longer than twenty characters"}',
  },
  response: {
    status: 422,
    statusText: 'Unprocessable Entity',
    headers: { 'cache-control': 'no-store', 'set-cookie': 'session=secret' },
    body: '{"status":"invalid"}',
  },
  ms: 12,
};

test.describe('API test logger: console', () => {
  /**
   * Steps:
   * 1. Log one exchange at the `full` level, capturing what is printed.
   * 2. Check the whole layout: a timestamp and test title, the method and URL, the request
   *    body, the request headers as a table, then the response status and time, its body
   *    and its headers as a table.
   */
  test('full shows the request and the response', () => {
    const printed: string[] = [];
    const short = { ...exchange, request: { ...exchange.request, body: '{"a":1}' } };
    new HttpLogger(config('full'), 'x.log', (text) => printed.push(text)).log(short);

    expect(printed.join('\n')).toBe(
      [
        '[2026-12-16T12:00:00.000Z]: api › example',
        '  POST http://127.0.0.1:3100/api/contact',
        '  Body: {"a":1}',
        '  Headers:',
        '    ┌───────────────┬────────────────────┐',
        '    │ (index)       │ Value              │',
        '    ├───────────────┼────────────────────┤',
        "    │ authorization │ '[redacted]'       │",
        "    │ content-type  │ 'application/json' │",
        '    └───────────────┴────────────────────┘',
        '->Response: 422 Unprocessable Entity (12 ms)',
        '  Body: {"status":"invalid"}',
        '  Headers:',
        '    ┌───────────────┬──────────────┐',
        '    │ (index)       │ Value        │',
        '    ├───────────────┼──────────────┤',
        "    │ cache-control │ 'no-store'   │",
        "    │ set-cookie    │ '[redacted]' │",
        '    └───────────────┴──────────────┘',
      ].join('\n'),
    );
  });

  /**
   * Steps:
   * 1. Log an exchange with a header value longer than the table's 60-character column.
   * 2. Check the value wraps onto a second row with an empty name cell.
   */
  test('long header values wrap inside the table', () => {
    const printed: string[] = [];
    const long = {
      ...exchange,
      response: { ...exchange.response, headers: { vary: 'x'.repeat(70) } },
    } as HttpExchange;
    new HttpLogger(config('full'), 'x.log', (text) => printed.push(text)).log(long);

    const text = printed.join('\n');
    expect(text).toContain(`│ vary    │ '${'x'.repeat(59)} │`);
    expect(text).toContain(`│         │ ${'x'.repeat(11)}'${' '.repeat(48)} │`);
  });

  /**
   * Steps:
   * 1. Log one exchange in the `list` style, for proportional fonts.
   * 2. Check headers come as `name: 'value'` lines with no box characters.
   */
  test('the list style writes headers as plain lines', () => {
    const printed: string[] = [];
    new HttpLogger(config('full', undefined, 'list'), 'x.log', (t) => printed.push(t)).log(
      exchange,
    );
    const text = printed.join('\n');
    expect(text).toContain(
      "  Headers:\n    authorization: '[redacted]'\n    content-type: 'application/json'",
    );
    expect(text).toContain("    cache-control: 'no-store'");
    expect(text).not.toMatch(/[│┌└─]/);
  });

  /**
   * Steps:
   * 1. Log an exchange whose request body is longer than the console limit (20 here).
   * 2. Check the console shows the first 20 characters and says how many were cut.
   */
  test('long bodies are cut on the console and say so', () => {
    const printed: string[] = [];
    new HttpLogger(config('full'), 'x.log', (text) => printed.push(text)).log(exchange);
    expect(printed.join('\n')).toContain('  Body: {"name":"Jane Smith"... [50 more characters]');
  });

  /**
   * Steps:
   * 1. Log with a request Authorization header and a response Set-Cookie header.
   * 2. Check both values are printed as `[redacted]` and the secret never appears.
   */
  test('secret headers are redacted', () => {
    const printed: string[] = [];
    new HttpLogger(config('full'), 'x.log', (text) => printed.push(text)).log(exchange);
    const text = printed.join('\n');
    expect(text).toMatch(/│ authorization +│ '\[redacted\]' +│/);
    expect(text).toMatch(/│ set-cookie +│ '\[redacted\]' +│/);
    expect(text).not.toContain('secret');
  });

  /**
   * Steps:
   * 1. Log at `summary`, then at `off`.
   * 2. Check summary prints one line with timestamp, method, URL, status and time, and off
   *    prints nothing.
   */
  test('summary prints one line, off prints nothing', () => {
    const summary: string[] = [];
    new HttpLogger(config('summary'), 'x.log', (text) => summary.push(text)).log(exchange);
    expect(summary).toEqual([
      '[2026-12-16T12:00:00.000Z]: POST http://127.0.0.1:3100/api/contact -> 422 Unprocessable Entity (12 ms)',
    ]);

    const off: string[] = [];
    new HttpLogger(config('off'), 'x.log', (text) => off.push(text)).log(exchange);
    expect(off).toEqual([]);
  });

  /**
   * Steps:
   * 1. Log a call with a body and a call with none at `compact`.
   * 2. Check each is one line with timestamp, method, URL, the request data (cut to the
   *    console limit) and the outcome, with no headers, and that an empty body adds nothing.
   */
  test('compact prints one line with the data and no headers', () => {
    const printed: string[] = [];
    const logger = new HttpLogger(config('compact'), 'x.log', (text) => printed.push(text));
    logger.log(exchange);
    logger.log({ ...exchange, request: { ...exchange.request, method: 'GET', body: '' } });
    expect(printed).toEqual([
      '[2026-12-16T12:00:00.000Z]: POST http://127.0.0.1:3100/api/contact {"name":"Jane Smith"... [50 more characters] -> 422 Unprocessable Entity (12 ms)',
      '[2026-12-16T12:00:00.000Z]: GET http://127.0.0.1:3100/api/contact -> 422 Unprocessable Entity (12 ms)',
    ]);
    expect(printed.join('\n')).not.toMatch(/Headers|content-type|│/);
  });
});

test.describe('API test logger: files', () => {
  /**
   * Steps:
   * 1. Log one exchange with files enabled.
   * 2. Check the file holds one JSON line with the full, uncut body and redacted headers.
   */
  test('each exchange is one JSON line, uncut and redacted', ({}, testInfo) => {
    const dir = testInfo.outputPath('logs');
    new HttpLogger(config('off', dir), 'api.log').log(exchange);

    const lines = readFileSync(join(dir, 'api.log'), 'utf8').trimEnd().split('\n');
    expect(lines).toHaveLength(1);
    const logged = JSON.parse(lines[0] ?? '') as HttpExchange;
    expect(logged.request.body).toBe(exchange.request.body);
    expect(logged.request.headers.authorization).toBe('[redacted]');
  });

  /**
   * Steps:
   * 1. Log with files disabled (the default).
   * 2. Check no log folder is created.
   */
  test('nothing is written when files are off', ({}, testInfo) => {
    const dir = testInfo.outputPath('logs');
    new HttpLogger({ ...config('off'), file: { ...config('off').file, dir } }, 'api.log').log(
      exchange,
    );
    expect(existsSync(dir)).toBe(false);
  });

  /**
   * Steps:
   * 1. Write 100-byte lines to a file capped at 250 bytes that keeps 3 files.
   * 2. After 7 lines (enough for 4 files' worth), check exactly 3 files remain:
   *    the current one and `.1`, `.2`, each within the cap.
   * 3. Check the newest lines are in the current file, the next newest in `.1`, and the
   *    oldest have been deleted.
   */
  test('files roll over by size and only the newest are kept', ({}, testInfo) => {
    const dir = testInfo.outputPath('roll');
    const path = join(dir, 'api.log');
    const file = new RotatingFile(path, 250, 3);
    makeDir(dir);
    for (let i = 1; i <= 7; i += 1) file.write(String(i).repeat(99));

    expect(readdirSync(dir).sort()).toEqual(['api.log', 'api.log.1', 'api.log.2']);
    const read = (name: string) => readFileSync(join(dir, name), 'utf8');
    expect(read('api.log')).toBe(`${'7'.repeat(99)}\n`);
    expect(read('api.log.1')).toBe(`${'5'.repeat(99)}\n${'6'.repeat(99)}\n`);
    expect(read('api.log.2')).toBe(`${'3'.repeat(99)}\n${'4'.repeat(99)}\n`);
  });

  /**
   * Steps:
   * 1. Keep only one file, capped at 150 bytes, and write three 100-byte lines.
   * 2. Check one file remains, holding only the last line.
   */
  test('with one file kept, a full file starts over', ({}, testInfo) => {
    const dir = testInfo.outputPath('one');
    makeDir(dir);
    const file = new RotatingFile(join(dir, 'api.log'), 150, 1);
    for (const line of ['a', 'b', 'c']) file.write(line.repeat(99));

    expect(readdirSync(dir)).toEqual(['api.log']);
    expect(readFileSync(join(dir, 'api.log'), 'utf8')).toBe(`${'c'.repeat(99)}\n`);
  });
});

test.describe('API test logger: settings', () => {
  /**
   * Steps:
   * 1. Load the settings with no environment variables: check the defaults are console
   *    `full` (what `auto` means locally) in the `table` style, and files off.
   * 2. Load them with every `API_LOG_*` variable set: check each one wins.
   */
  test('the config file gives the defaults and the environment overrides them', () => {
    const defaults = loadLogConfig({});
    expect(defaults.console.level).toBe('full');
    expect(defaults.console.style).toBe('table');
    expect(defaults.file.enabled).toBe(false);

    const set = loadLogConfig({
      API_LOG_CONSOLE: 'summary',
      API_LOG_STYLE: 'list',
      API_LOG_FILE: '1',
      API_LOG_DIR: 'elsewhere',
      API_LOG_MAX_SIZE_KB: '64',
      API_LOG_MAX_FILES: '9',
    });
    expect(set.console.level).toBe('summary');
    expect(set.console.style).toBe('list');
    expect(set.file).toEqual({ enabled: true, dir: 'elsewhere', maxSizeKb: 64, maxFiles: 9 });
  });

  /**
   * Steps:
   * 1. Load the settings as CI does (`CI` set) and as the `@smoke` run against production does
   *    (`BASE_URL` set): check `auto` turns the console off.
   * 2. Load them with `API_LOG_CONSOLE` also set: check it wins in CI, and that `auto` can
   *    be asked for by name.
   */
  test('auto is off in CI and against a deployed site, unless overridden', () => {
    expect(loadLogConfig({ CI: 'true' }).console.level).toBe('off');
    expect(loadLogConfig({ BASE_URL: 'https://example.com' }).console.level).toBe('off');
    expect(loadLogConfig({ CI: 'true', API_LOG_CONSOLE: 'full' }).console.level).toBe('full');
    expect(loadLogConfig({ API_LOG_CONSOLE: 'auto' }).console.level).toBe('full');
  });

  /**
   * Steps:
   * 1. Load the settings with a misspelt level or style, a zero file count and a size that is not a
   *    number.
   * 2. Check each fails with a message naming the variable, instead of logging oddly.
   */
  test('a bad setting fails loudly', () => {
    expect(() => loadLogConfig({ API_LOG_CONSOLE: 'verbose' })).toThrow(/API_LOG_CONSOLE/);
    expect(() => loadLogConfig({ API_LOG_STYLE: 'grid' })).toThrow(/API_LOG_STYLE/);
    expect(() => loadLogConfig({ API_LOG_MAX_FILES: '0' })).toThrow(/API_LOG_MAX_FILES/);
    expect(() => loadLogConfig({ API_LOG_MAX_SIZE_KB: 'big' })).toThrow(/API_LOG_MAX_SIZE_KB/);
  });
});

test.describe('API test logger: wrapping a request', () => {
  /**
   * Steps:
   * 1. Wrap the `request` fixture with a logger that captures what it logs.
   * 2. POST a valid message to the contact endpoint through it.
   * 3. Check the test still reads the response normally, and one exchange was logged with
   *    the real URL, the JSON content type, the payload and the response.
   */
  test('logs a real call and leaves the response readable', async ({ request }) => {
    const logged: HttpExchange[] = [];
    const logger = new HttpLogger(config('off'), 'x.log');
    logger.log = (entry) => logged.push(entry);
    const data = {
      name: 'Jane Smith',
      email: 'jane@example.com',
      jobUrl: '',
      message: 'A message long enough to send.',
    };

    const response = await withLogging(request, logger, 'logging test').post('/api/contact', {
      data,
    });

    expect(await response.json()).toEqual({ status: 'sent' });
    expect(logged).toHaveLength(1);
    const [entry] = logged;
    expect(entry?.request).toEqual({
      method: 'POST',
      url: expect.stringMatching(/\/api\/contact$/) as unknown as string,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    expect(entry?.response).toMatchObject({ status: 200, body: '{"status":"sent"}' });
  });
});

/** Creates a folder for a file test. */
function makeDir(dir: string) {
  mkdirSync(dir, { recursive: true });
}

test.describe('API test logger: test attachment', () => {
  /**
   * Steps:
   * 1. Describe an exchange with a logger whose console is `off` and in the `list` style.
   * 2. Check the text, which the fixture attaches to each test as `api-log.txt`, is still
   *    the full entry with header tables and redacted secrets: attachments show in a
   *    fixed-width font, so tables line up there whatever the console uses.
   */
  test('the attached log is the full table layout whatever the console shows', () => {
    const text = new HttpLogger(config('off', undefined, 'list'), 'x.log').describe(exchange);
    expect(text).toContain('[2026-12-16T12:00:00.000Z]: api › example');
    expect(text).toMatch(/│ authorization +│ '\[redacted\]' +│/);
    expect(text).toContain('->Response: 422 Unprocessable Entity (12 ms)');
    expect(text).not.toContain('secret');
  });
});
