// Rebuilds the sample data behind the /tests page from the suite's current test list:
//   node scripts/sample-test-runs.mjs
//
// - sample-runs.json: every test Playwright lists, with made-up timings and two planted failures.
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

function results(fails) {
  const byTest = tests.map((test) => {
    const byProject = test.projects.map((project) => {
      const area = baseMs[test.file.split('/')[0]] ?? 800;
      const ms = Math.round(area * (slowdown[project] ?? 1) * (0.6 + random() * 0.9));
      return [project, fails(test, project) ? ['failed', ms + 5000, error] : ['passed', ms]];
    });
    return [test.id, Object.fromEntries(byProject)];
  });
  return Object.fromEntries(byTest);
}

const runs = [
  {
    id: '2481',
    branch: 'develop',
    commit: 'a208c1a',
    message: 'Merge pull request #38 from ricalver/feature/hero-refresh',
    startedAt: '2026-12-19T22:51:36Z',
    durationMs: 408_000,
    results: results(() => false),
  },
  {
    id: '2476',
    branch: 'feature/contact-copy',
    commit: '3c19e2f',
    message: 'feat(web): shorten the contact form copy',
    startedAt: '2026-12-18T21:05:00Z',
    durationMs: 432_000,
    results: results(
      (test, project) =>
        test.title === 'a valid message is accepted and the form resets' &&
        /webkit|safari/.test(project),
    ),
  },
];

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
write('sample-runs.json', { projects, tests, runs });
write('sample-sources.json', { blocks, tests: byTest });
execFileSync(
  process.execPath,
  [createRequire(import.meta.url).resolve('prettier/bin/prettier.cjs'), '--write', out],
  { cwd: root, stdio: 'ignore' },
);
console.log(`${tests.length} tests, ${blocks.length} code blocks`);
