// Turns a Playwright HTML report into the small report the /tests page shows: each test, its
// result in each project, and its code.
//
// The small report is public. Only the fields picked below are copied, because the HTML report
// also holds commit authors' email addresses, and addresses and secrets in errors are hidden.
import { createHash } from 'node:crypto';
import { scrubSipText } from '@portfolio/web/apps/sip-phone/core/scrub.ts';
import { strFromU8, unzipSync } from 'fflate';
import ts from 'typescript';

const statusOf = { expected: 'passed', skipped: 'skipped', unexpected: 'failed', flaky: 'failed' };

/** A failure's message without terminal colors, short enough to show. */
function errorOf(details, testId) {
  const test = details.tests.find((candidate) => candidate.testId === testId);
  const error = test?.results.at(-1)?.errors?.[0];
  const text = typeof error === 'string' ? error : (error?.message ?? 'No error recorded.');
  // Hidden before it is cut, so a value can't lose the part that shows what it is.
  return scrubSipText(text.replace(/\u001b\[[\d;]*m/g, '')).slice(0, 1500);
}

/**
 * Looks up a test's code in a spec file, doc comment included, by its line and title. A pull
 * request's run tests a merge, so its lines can be off from the branch's own file; then the title
 * alone finds the test.
 */
function codeFinder(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const calls = [];
  (function visit(node) {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      const doc = ts.getLeadingCommentRanges(text, node.getFullStart())?.at(-1);
      const start = doc?.pos ?? node.getStart(source);
      const indent = source.getLineAndCharacterOfPosition(start).character;
      const code = text.slice(start, node.getEnd()).split('\n');
      const dedent = new RegExp(`^ {0,${indent}}`);
      const [name] = node.expression.arguments;
      calls.push({
        line,
        // Undefined for a title made in a loop.
        title: name && ts.isStringLiteralLike(name) ? name.text : undefined,
        code: code.map((row, i) => (i ? row.replace(dedent, '') : row)).join('\n'),
      });
    }
    ts.forEachChild(node, visit);
  })(source);
  return (line, title) => {
    const onLine = calls.find((call) => call.line === line);
    if (onLine && (onLine.title ?? title) === title) return onLine.code;
    const named = calls.filter((call) => call.title === title);
    return named.length === 1 ? named[0].code : '';
  };
}

/**
 * The small report of one or more HTML reports: a pull request runs the smoke tests and the specs
 * it changed separately. `readSpec` gets a spec file's text, as it was at the commit that was tested,
 * from its path under tests/e2e.
 */
export function testReport(htmls, { commit, readSpec }) {
  const projects = [];
  const tests = new Map();
  const results = {};
  const blocks = [];
  const codeOf = {};

  function add(html) {
    const zip = html.match(/data:application\/zip;base64,([\w+/=]+)/)?.[1];
    if (!zip) throw new Error('No data in the HTML report');
    const files = unzipSync(Buffer.from(zip, 'base64'));
    const read = (name) => JSON.parse(strFromU8(files[name]));
    const report = read('report.json');
    for (const { fileName, fileId, tests: inFile } of report.files) {
      const codeOfTest = codeFinder(fileName, readSpec(fileName));
      for (const test of inFile) {
        const { title, projectName: project, location } = test;
        const describe = test.path.join(' › ');
        // The same test has the same id in every run, whatever line it is on.
        const key = [fileName, describe, title].join('|');
        const id = createHash('sha1').update(key).digest('hex').slice(0, 12);
        const status = statusOf[test.outcome];
        const ms = Math.round(test.duration);
        (results[id] ??= {})[project] =
          status === 'failed'
            ? ['failed', ms, errorOf(read(`${fileId}.json`), test.testId)]
            : [status, ms];
        if (!projects.includes(project)) projects.push(project);
        const known = tests.get(id);
        if (known) {
          if (!known.projects.includes(project)) known.projects.push(project);
          continue;
        }
        const tags = [...new Set(`${describe} ${title}`.match(/@\w+/g) ?? [])];
        const line = location.line;
        tests.set(id, { id, file: fileName, line, describe, title, projects: [project], tags });
        // Tests written in a loop share one block.
        const block = codeOfTest(line, title);
        const same = blocks.indexOf(block);
        codeOf[id] = same === -1 ? blocks.push(block) - 1 : same;
      }
    }
    return { startedAt: report.startTime ?? report.metadata.startTime, ms: report.duration };
  }

  const parts = htmls.map(add);
  return {
    commit: commit.slice(0, 7),
    startedAt: new Date(parts[0].startedAt).toISOString(),
    durationMs: Math.round(parts.reduce((sum, part) => sum + part.ms, 0)),
    projects,
    tests: [...tests.values()],
    results,
    blocks,
    codeOf,
  };
}

/** How many results a small report has of each kind. */
export function countResults(report) {
  const counts = { passed: 0, failed: 0, skipped: 0 };
  for (const byProject of Object.values(report.results)) {
    for (const [status] of Object.values(byProject)) counts[status] += 1;
  }
  return counts;
}
