/**
 * Request and response logging for tests that call the site's endpoints directly with
 * Playwright's `request` fixture. Import `test` and `expect` from here instead of from
 * `@playwright/test` and every call the test makes is logged: method and URL, request
 * headers and payload, then the response status, headers and body, and how long it took.
 *
 * Settings come from `tests/logging.config.json`, and environment variables override them:
 *
 * - `API_LOG_CONSOLE`: `auto` (default), `full`, `compact`, `summary` or `off`. `full` shows
 *   every detail, header tables included. `compact` is one line per call with the time,
 *   method, URL, request data and outcome, and no headers. `summary` is the same line without
 *   the data. `auto` turns the console off in CI (`CI` set) and against a deployed site
 *   (`BASE_URL` set, such as the `@smoke` run against production), and picks `full` for
 *   local runs. Attachments and files still carry the log when the console is off.
 * - `API_LOG_STYLE`: `table` (default) lays headers out in a box for terminals; `list` writes
 *   `name: 'value'` lines, which stay readable in proportional fonts such as UI mode's
 *   console pane.
 * - `API_LOG_FILE`: `1` to also write the log to disk (off by default).
 * - `API_LOG_DIR`: where the files go, relative to the test package (default `logs`).
 * - `API_LOG_MAX_SIZE_KB`, `API_LOG_MAX_FILES`: rollover. When a file would pass the size,
 *   it is renamed `.1` (older ones move up to `.2`, `.3`...) and a new one starts; only
 *   `maxFiles` files are kept in all.
 *
 * On disk each call is one JSON line, so the files can be searched or loaded into a tool.
 * Each Playwright worker writes its own file (`api-worker-0.log`, ...), so parallel workers
 * never write to or roll over the same file at once.
 *
 * @packageDocumentation
 */

import { test as base } from '@playwright/test';
import type { APIRequestContext, APIResponse, TestInfo } from '@playwright/test';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

export { expect } from '@playwright/test';

/**
 * How much the console shows: every detail, one line per call with its data, one line per
 * call without it, or nothing.
 */
export type ConsoleLevel = 'full' | 'compact' | 'summary' | 'off';

/** A console level as written in the config file or `API_LOG_CONSOLE`, before `auto` is resolved. */
export type ConsoleSetting = ConsoleLevel | 'auto';

const consoleSettings: readonly ConsoleSetting[] = ['auto', 'full', 'compact', 'summary', 'off'];

/**
 * How headers are laid out in a full entry: a boxed table, which lines up only in a
 * fixed-width font (a terminal), or a plain `name: value` list, which reads well anywhere,
 * such as the proportional font of the console pane in Playwright's UI mode.
 */
export type HeaderStyle = 'table' | 'list';

/** The logging settings, after the environment has been applied to the config file. */
export interface LogConfig {
  /** Console output. */
  console: {
    /** How much to show. */
    level: ConsoleLevel;
    /** How headers are laid out in full entries. */
    style: HeaderStyle;
    /** Longer bodies are cut on the console (never in the file) and marked as cut. */
    maxBodyChars: number;
  };
  /** On-disk output. */
  file: {
    /** Whether to write files at all. */
    enabled: boolean;
    /** The folder, relative to the directory the tests run in. */
    dir: string;
    /** Roll a file over before it passes this size. */
    maxSizeKb: number;
    /** How many files to keep for each worker, the current one included. */
    maxFiles: number;
  };
  /** Header names (any case) whose values are replaced with `[redacted]`. */
  redactHeaders: string[];
}

const configPath = new URL('../../logging.config.json', import.meta.url);

/**
 * Reads `tests/logging.config.json` and applies any `API_LOG_*` environment variables.
 *
 * @param env - The environment to read; the process environment by default.
 * @returns The settings to log with.
 */
export function loadLogConfig(env: NodeJS.ProcessEnv = process.env): LogConfig {
  const file = JSON.parse(readFileSync(configPath, 'utf8')) as Omit<LogConfig, 'console'> & {
    console: Omit<LogConfig['console'], 'level'> & { level: ConsoleSetting };
  };
  const setting = env.API_LOG_CONSOLE ?? file.console.level;
  if (!consoleSettings.includes(setting as ConsoleSetting)) {
    throw new Error(`API_LOG_CONSOLE must be ${consoleSettings.join(', ')}, not "${setting}".`);
  }
  const level = setting === 'auto' ? autoLevel(env) : (setting as ConsoleLevel);
  const style = env.API_LOG_STYLE ?? file.console.style;
  if (!['table', 'list'].includes(style)) {
    throw new Error(`API_LOG_STYLE must be table or list, not "${style}".`);
  }
  return {
    console: {
      level,
      style: style as HeaderStyle,
      maxBodyChars: file.console.maxBodyChars,
    },
    file: {
      enabled: env.API_LOG_FILE === undefined ? file.file.enabled : env.API_LOG_FILE === '1',
      dir: env.API_LOG_DIR ?? file.file.dir,
      maxSizeKb: positive(env.API_LOG_MAX_SIZE_KB, file.file.maxSizeKb, 'API_LOG_MAX_SIZE_KB'),
      maxFiles: positive(env.API_LOG_MAX_FILES, file.file.maxFiles, 'API_LOG_MAX_FILES'),
    },
    redactHeaders: file.redactHeaders.map((name) => name.toLowerCase()),
  };
}

/**
 * The level `auto` stands for: `off` when the run is in CI or against a deployed site
 * (`BASE_URL` set), where nobody reads the console and the report attachments keep the log,
 * and `full` on a developer's machine.
 *
 * @param env - The environment to read.
 * @returns The console level to use.
 */
export function autoLevel(env: NodeJS.ProcessEnv): ConsoleLevel {
  return env.CI || env.BASE_URL ? 'off' : 'full';
}

function positive(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${name} must be a whole number above 0, not "${value}".`);
  }
  return number;
}

/**
 * A log file that rolls over by size and keeps a fixed number of files: `name`, `name.1`
 * (the newest old one) up to `name.<maxFiles - 1>`. Only one process may write to a given
 * file, which is why each Playwright worker gets its own.
 */
export class RotatingFile {
  /**
   * @param path - The current file.
   * @param maxBytes - Roll over before the file would pass this size.
   * @param maxFiles - Files to keep, the current one included.
   */
  constructor(
    readonly path: string,
    readonly maxBytes: number,
    readonly maxFiles: number,
  ) {}

  /**
   * Appends one line, rolling the file over first if the line would take it past the size.
   * A single line larger than the limit still gets a file of its own.
   *
   * @param line - The text to write; a line break is added.
   */
  write(line: string): void {
    const text = `${line}\n`;
    const size = existsSync(this.path) ? statSync(this.path).size : 0;
    if (size > 0 && size + Buffer.byteLength(text) > this.maxBytes) this.rollOver();
    appendFileSync(this.path, text);
  }

  private rollOver(): void {
    const oldest = `${this.path}.${this.maxFiles - 1}`;
    if (this.maxFiles === 1) {
      rmSync(this.path, { force: true });
      return;
    }
    rmSync(oldest, { force: true });
    for (let i = this.maxFiles - 2; i >= 1; i -= 1) {
      if (existsSync(`${this.path}.${i}`)) renameSync(`${this.path}.${i}`, `${this.path}.${i + 1}`);
    }
    renameSync(this.path, `${this.path}.1`);
  }
}

/** One logged call: what was sent and what came back. */
export interface HttpExchange {
  /** When the call started, as an ISO time. */
  time: string;
  /** The test that made the call, as Playwright titles it. */
  test: string;
  /** What was sent. */
  request: { method: string; url: string; headers: Record<string, string>; body: string };
  /** What came back, or the error if the call failed outright. */
  response:
    | { status: number; statusText: string; headers: Record<string, string>; body: string }
    | { error: string };
  /** How long the call took. */
  ms: number;
}

/** Writes exchanges to the console and, when enabled, to a rotating file. */
export class HttpLogger {
  private readonly file: RotatingFile | undefined;

  /**
   * @param config - The settings, usually from {@link loadLogConfig}.
   * @param fileName - The log file's name inside the configured folder.
   * @param print - Where console output goes; `console.log` by default.
   */
  constructor(
    readonly config: LogConfig,
    fileName: string,
    // The log is what this console output is for, so console.log is meant here.
    // eslint-disable-next-line no-console
    private readonly print: (text: string) => void = (text) => console.log(text),
  ) {
    if (config.file.enabled) {
      const dir = resolve(config.file.dir);
      mkdirSync(dir, { recursive: true });
      this.file = new RotatingFile(
        join(dir, fileName),
        config.file.maxSizeKb * 1024,
        config.file.maxFiles,
      );
    }
  }

  /**
   * Logs one exchange. Headers named in `redactHeaders` are hidden in both outputs.
   *
   * @param exchange - The call to log.
   */
  log(exchange: HttpExchange): void {
    const clean = this.redact(exchange);
    const { level, style } = this.config.console;
    if (level !== 'off') this.print(this.format(clean, level, style));
    this.file?.write(JSON.stringify(clean));
  }

  /**
   * The full entry for one exchange as a table, redacted, whatever the console settings.
   * The fixture attaches these to each test, where reports show them in a fixed-width font.
   *
   * @param exchange - The call to describe.
   * @returns The entry's text.
   */
  describe(exchange: HttpExchange): string {
    return this.format(this.redact(exchange), 'full', 'table');
  }

  private redact(exchange: HttpExchange): HttpExchange {
    const hide = (headers: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(headers).map(([name, value]) => [
          name,
          this.config.redactHeaders.includes(name.toLowerCase()) ? '[redacted]' : value,
        ]),
      );
    const { response } = exchange;
    return {
      ...exchange,
      request: { ...exchange.request, headers: hide(exchange.request.headers) },
      response: 'error' in response ? response : { ...response, headers: hide(response.headers) },
    };
  }

  /**
   * The console layout at `full` (`compact` and `summary` are single lines):
   *
   * ```text
   * [2026-12-16T21:45:57.123Z]: api › contact endpoint › accepts a valid message
   *   POST http://127.0.0.1:3100/api/contact
   *   Body: {"name":"Jane Smith", ...}
   *   Headers:
   *     ┌──────────────┬────────────────────┐
   *     │ (index)      │ Value              │
   *     ├──────────────┼────────────────────┤
   *     │ content-type │ 'application/json' │
   *     └──────────────┴────────────────────┘
   * ->Response: 200 OK (14 ms)
   *   Body: {"status":"sent"}
   *   Headers:
   *     ...
   * ```
   *
   * The time is until the whole response arrived: Playwright's request API does not report
   * when the first byte came, so a true time to first byte cannot be shown.
   */
  private format(
    { time, request, response, ms, test }: HttpExchange,
    level: ConsoleLevel,
    style: HeaderStyle,
  ): string {
    const headers = style === 'table' ? headerTable : headerList;
    const outcome =
      'error' in response
        ? `failed: ${response.error}`
        : `${response.status} ${response.statusText}`;
    if (level === 'summary') {
      return `[${time}]: ${request.method} ${request.url} -> ${outcome} (${ms} ms)`;
    }
    if (level === 'compact') {
      const data = request.body === '' ? '' : ` ${this.cut(request.body)}`;
      return `[${time}]: ${request.method} ${request.url}${data} -> ${outcome} (${ms} ms)`;
    }

    const lines = [`[${time}]: ${test}`, `  ${request.method} ${request.url}`];
    lines.push(`  Body: ${this.cut(request.body)}`, ...headers(request.headers));
    if ('error' in response) {
      lines.push(`->Response: ${outcome} (${ms} ms)`);
    } else {
      lines.push(`->Response: ${outcome} (${ms} ms)`);
      lines.push(`  Body: ${this.cut(response.body)}`, ...headers(response.headers));
    }
    return lines.join('\n');
  }

  private cut(body: string): string {
    if (body === '') return '(empty)';
    const max = this.config.console.maxBodyChars;
    return body.length <= max
      ? body
      : `${body.slice(0, max)}... [${body.length - max} more characters]`;
  }
}

/** Headers as an indented `name: 'value'` list, sorted by name, for proportional fonts. */
function headerList(headers: Record<string, string>): string[] {
  const names = Object.keys(headers).sort();
  if (names.length === 0) return ['  Headers: (none)'];
  return ['  Headers:', ...names.map((name) => `    ${name}: '${headers[name] ?? ''}'`)];
}

/** Header values wider than this wrap onto the next row of the table. */
const maxValueWidth = 60;

/**
 * Headers as a boxed table in the style of `console.table`, sorted by name, values quoted.
 * Long values wrap within their column so the table stays readable in a terminal.
 */
function headerTable(headers: Record<string, string>): string[] {
  const names = Object.keys(headers).sort();
  if (names.length === 0) return ['  Headers: (none)'];

  const rows = names.flatMap((name) => {
    const value = `'${headers[name] ?? ''}'`;
    const pieces: string[] = [];
    for (let at = 0; at < value.length; at += maxValueWidth) {
      pieces.push(value.slice(at, at + maxValueWidth));
    }
    return pieces.map((piece, i) => [i === 0 ? name : '', piece] as const);
  });
  const width = (column: 0 | 1, title: string) =>
    Math.max(title.length, ...rows.map((row) => row[column].length));
  const a = width(0, '(index)');
  const b = width(1, 'Value');
  const line = (left: string, middle: string, right: string) =>
    `    ${left}${'─'.repeat(a + 2)}${middle}${'─'.repeat(b + 2)}${right}`;
  const row = (first: string, second: string) => `    │ ${first.padEnd(a)} │ ${second.padEnd(b)} │`;

  return [
    '  Headers:',
    line('┌', '┬', '┐'),
    row('(index)', 'Value'),
    line('├', '┼', '┤'),
    ...rows.map(([name, value]) => row(name, value)),
    line('└', '┴', '┘'),
  ];
}

/** The options a request method takes, as far as logging needs them. */
interface CallOptions {
  method?: string;
  headers?: Record<string, string>;
  data?: unknown;
  form?: unknown;
  multipart?: unknown;
}

const methods = ['fetch', 'get', 'post', 'put', 'patch', 'delete', 'head'] as const;

/**
 * What Playwright will send for a call: the headers the test set, plus the content type it
 * adds for `data` and `form`, and the payload as text. Headers Playwright always adds itself
 * (user agent, accept, content length) are left out.
 */
function describeRequest(options: CallOptions | undefined): {
  headers: Record<string, string>;
  body: string;
} {
  const headers: Record<string, string> = {};
  let body = '';
  if (options?.form !== undefined) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(options.form as Record<string, string>).toString();
  } else if (options?.multipart !== undefined) {
    headers['content-type'] = 'multipart/form-data';
    body = '(multipart form)';
  } else if (typeof options?.data === 'string') {
    body = options.data;
  } else if (Buffer.isBuffer(options?.data)) {
    body = `(${options.data.byteLength} bytes)`;
  } else if (options?.data !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.data);
  }
  for (const [name, value] of Object.entries(options?.headers ?? {}))
    headers[name.toLowerCase()] = value;
  return { headers, body };
}

/**
 * Wraps a request context so that every call through it is logged. The response is handed
 * back as Playwright gave it; its body is read for the log, and Playwright keeps it, so the
 * test can still read it.
 *
 * @param request - The context to wrap.
 * @param logger - Where to log.
 * @param testTitle - The test's name, to tie each entry to its test.
 * @returns A context that behaves exactly like `request`.
 */
export function withLogging(
  request: APIRequestContext,
  logger: Pick<HttpLogger, 'log'>,
  testTitle: string,
): APIRequestContext {
  return new Proxy(request, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== 'function' || !methods.includes(property as (typeof methods)[number])) {
        return value;
      }
      return async (urlOrRequest: string, options?: CallOptions) => {
        const method = (
          options?.method ?? (property === 'fetch' ? 'GET' : String(property))
        ).toUpperCase();
        const sent = describeRequest(options);
        const time = new Date().toISOString();
        const start = performance.now();
        const call = value as (url: string, options?: CallOptions) => Promise<APIResponse>;
        try {
          const response = await call.call(target, urlOrRequest, options);
          logger.log({
            time,
            test: testTitle,
            request: { method, url: response.url(), ...sent },
            response: {
              status: response.status(),
              statusText: response.statusText(),
              headers: response.headers(),
              body: await response.text(),
            },
            ms: Math.round(performance.now() - start),
          });
          return response;
        } catch (error) {
          logger.log({
            time,
            test: testTitle,
            request: { method, url: String(urlOrRequest), ...sent },
            response: { error: error instanceof Error ? error.message : String(error) },
            ms: Math.round(performance.now() - start),
          });
          throw error;
        }
      };
    },
  });
}

/** The test title Playwright shows, without the file name: `describe › test`. */
function titleOf(testInfo: TestInfo): string {
  return [testInfo.project.name, ...testInfo.titlePath.slice(1)].filter(Boolean).join(' › ');
}

/**
 * Playwright's `test` with a logging `request` fixture, and a worker-scoped logger so each
 * worker writes its own file. Each test also gets its calls attached as `api-log.txt`, which
 * the HTML report and UI mode's Attachments tab show in a fixed-width font, so the header
 * tables line up there even when the console pane does not.
 */
export const test = base.extend<object, { httpLogger: HttpLogger }>({
  httpLogger: [
    // Playwright needs the empty pattern to see that this fixture uses no others.
    async ({}, use, workerInfo) => {
      await use(new HttpLogger(loadLogConfig(), `api-worker-${workerInfo.parallelIndex}.log`));
    },
    { scope: 'worker' },
  ],
  request: async ({ request, httpLogger }, use, testInfo) => {
    const entries: string[] = [];
    const sink = {
      log(exchange: HttpExchange) {
        httpLogger.log(exchange);
        entries.push(httpLogger.describe(exchange));
      },
    };
    await use(withLogging(request, sink, titleOf(testInfo)));
    if (entries.length > 0) {
      await testInfo.attach('api-log.txt', {
        body: entries.join('\n\n'),
        contentType: 'text/plain',
      });
    }
  },
});
