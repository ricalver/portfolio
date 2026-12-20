// Rebuilds the sample data behind the /tests page from the suite's current test list:
//   node scripts/sample-test-runs.mjs
//
// - sample-runs.json: every test Playwright lists, with three made-up runs of develop, two planted
//   failures, and the totals of earlier runs for the history chart.
// - sample-sources.json: each test's own code, cut from its spec file, doc comment included.
//
// Run it after tests are added, renamed or changed. Once CI publishes real reports, the runs
// come from them and only the code lookup is still needed.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const e2e = `${root}tests/e2e`;
const out = `${root}apps/web/lib/test-runs`;

const cli = createRequire(`${e2e}/package.json`).resolve('@playwright/test/cli');
const list = JSON.parse(
  execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json'], {
    cwd: e2e,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }),
);
// Visual tests run only on Linux; leave them out so every machine writes the same file.
const isVisual = (name) => name.startsWith('visual');
const projects = list.config.projects.map((p) => p.name).filter((name) => !isVisual(name));

const tests = [];
function walk(suite, path) {
  for (const spec of suite.specs) {
    const describe = path.join(' › ');
    const ran = spec.tests.map((t) => t.projectName).filter((name) => !isVisual(name));
    if (ran.length === 0) continue;
    tests.push({
      id: spec.id,
      file: spec.file.replaceAll('\\', '/'),
      line: spec.line,
      describe,
      title: spec.title,
      projects: ran,
      tags: [...new Set(`${describe} ${spec.title}`.match(/@\w+/g) ?? [])],
    });
  }
  for (const child of suite.suites ?? []) {
    walk(child, child.title.includes('.spec.ts') ? path : [...path, child.title]);
  }
}
for (const suite of list.suites) walk(suite, []);

// A fixed seed, so rebuilding changes only what changed in the suite.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const baseMs = { a11y: 1800, contact: 1400, site: 900, api: 120 };
const slowdown = { firefox: 1.35, webkit: 1.25, 'mobile-chrome': 1.1, 'mobile-safari': 1.4 };
const error = [
  'Error: expect(locator).toHaveValue(expected) failed',
  '',
  "Locator: getByLabel('Message')",
  'Expected: ""',
  'Received: "Hello, I am hiring for a QA role."',
  'Timeout: 5000ms',
].join('\n');

// Skipped where the suite itself calls test.skip().
const skips = {
  'Ctrl+Enter in the message sends the form': /mobile/,
  'skip link moves focus to the main content': /mobile|webkit/,
  'Copy link puts the site address on the clipboard': /^(?!chromium)/,
};

function results(fails = () => false) {
  const byTest = tests.map((test) => {
    const byProject = test.projects.map((project) => {
      const area = baseMs[test.file.split('/')[0]] ?? 800;
      const ms = Math.round(area * (slowdown[project] ?? 1) * (0.6 + random() * 0.9));
      if (skips[test.title]?.test(project)) return [project, ['skipped', 0]];
      return [project, fails(test, project) ? ['failed', ms + 5000, error] : ['passed', ms]];
    });
    return [test.id, Object.fromEntries(byProject)];
  });
  return Object.fromEntries(byTest);
}

const merge = (number, branch) => `Merge pull request #${number} from ricalver/${branch}`;
const develop = { branch: 'develop' };

// Newest first, as the page lists them.
const runs = [
  {
    id: '2481',
    ...develop,
    commit: '157e9c2',
    message: merge(42, 'claude/bughunter-instructions'),
    startedAt: '2026-12-19T22:51:36Z',
    durationMs: 408_000,
    results: results(),
  },
  {
    id: '2476',
    ...develop,
    commit: '140dc63',
    message: merge(41, 'feature/broken-link-report'),
    startedAt: '2026-12-18T21:05:00Z',
    durationMs: 432_000,
    results: results(
      (test, project) =>
        test.title === 'a valid message is accepted and the form resets' &&
        /webkit|safari/.test(project),
    ),
  },
  {
    id: '2469',
    ...develop,
    commit: '17a0e68',
    message: merge(40, 'update/humanizer-copy'),
    startedAt: '2026-12-17T19:32:10Z',
    durationMs: 401_000,
    results: results(),
  },
];

/** A run's totals, as the history chart draws them. */
function totals({ id, commit, startedAt, durationMs, results: byTest }) {
  const statuses = Object.values(byTest).flatMap((byProject) =>
    Object.values(byProject).map(([status]) => status),
  );
  const count = (wanted) => statuses.filter((status) => status === wanted).length;
  return {
    id,
    commit,
    startedAt,
    durationMs,
    passed: count('passed'),
    failed: count('failed'),
    skipped: count('skipped'),
  };
}

// Totals of earlier runs, oldest first: id, commit, date, minutes, passed, failed, skipped.
const earlier = [
  ['2398', '6b729ba', '2026-12-06T18:20:00Z', 3.4, 318, 0, 4],
  ['2405', '3db113d', '2026-12-07T20:11:00Z', 3.6, 331, 0, 4],
  ['2411', '742e1fe', '2026-12-08T17:45:00Z', 4.4, 339, 6, 4],
  ['2417', '3b3124c', '2026-12-09T21:30:00Z', 3.9, 352, 0, 4],
  ['2426', '169f131', '2026-12-10T19:02:00Z', 4.1, 388, 0, 5],
  ['2433', 'd960778', '2026-12-12T16:40:00Z', 4.8, 431, 0, 5],
  ['2440', '9d6e93f', '2026-12-13T22:15:00Z', 5.6, 462, 3, 7],
  ['2448', 'e9cdd4d', '2026-12-14T18:55:00Z', 5.3, 497, 0, 7],
  ['2455', '0ae4984', '2026-12-15T20:27:00Z', 5.9, 548, 0, 9],
  ['2462', 'a208c1a', '2026-12-16T21:48:00Z', 6.3, 590, 0, 9],
].map(([id, commit, startedAt, minutes, passed, failed, skipped]) => ({
  id,
  commit,
  startedAt,
  durationMs: Math.round(minutes * 60_000),
  passed,
  failed,
  skipped,
}));
const history = [...earlier, ...runs.map(totals).reverse()];

/** The test call that starts on each line of a spec file, with its doc comment. */
function testBlocks(file) {
  const text = readFileSync(`${e2e}/${file}`, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const blocks = new Map();
  (function visit(node) {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      const doc = ts.getLeadingCommentRanges(text, node.getFullStart())?.at(-1);
      const start = doc?.pos ?? node.getStart(source);
      const indent = source.getLineAndCharacterOfPosition(start).character;
      const code = text.slice(start, node.getEnd()).split('\n');
      const dedent = new RegExp(`^ {0,${indent}}`);
      blocks.set(line, code.map((row, i) => (i ? row.replace(dedent, '') : row)).join('\n'));
    }
    ts.forEachChild(node, visit);
  })(source);
  return blocks;
}

// Tests written in a loop share one block, so keep each block once and point at it.
const blocks = [];
const byTest = {};
const files = new Map();
for (const test of tests) {
  if (!files.has(test.file)) files.set(test.file, testBlocks(test.file));
  const code = files.get(test.file).get(test.line);
  if (!code) throw new Error(`No test call at ${test.file}:${test.line}`);
  const known = blocks.indexOf(code);
  byTest[test.id] = known === -1 ? blocks.push(code) - 1 : known;
}

const write = (name, data) => writeFileSync(`${out}/${name}`, `${JSON.stringify(data)}\n`);
write('sample-runs.json', { projects, tests, runs, history });
write('sample-sources.json', { blocks, tests: byTest });
execFileSync(
  process.execPath,
  [createRequire(import.meta.url).resolve('prettier/bin/prettier.cjs'), '--write', out],
  { cwd: root, stdio: 'ignore' },
);
console.log(`${tests.length} tests, ${blocks.length} code blocks`);
