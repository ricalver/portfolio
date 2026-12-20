// Turns a Playwright HTML report into the small report the /tests page shows: each test, its
// result in each project, and its code.
//
// The small report is public. Only the fields picked below are copied, because the HTML report
// also holds commit authors' email addresses.
import { createHash } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import ts from 'typescript';

const statusOf = { expected: 'passed', skipped: 'skipped', unexpected: 'failed', flaky: 'failed' };

/** A failure's message without terminal colors, short enough to show. */
function errorOf(details, testId) {
  const test = details.tests.find((candidate) => candidate.testId === testId);
  const error = test?.results.at(-1)?.errors?.[0];
  const text = typeof error === 'string' ? error : (error?.message ?? 'No error recorded.');
  return text.replace(/\u001b\[[\d;]*m/g, '').slice(0, 1500);
}

/** The test call that starts on each line of a spec file, with its doc comment. */
function testBlocks(file, text) {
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

/**
 * The small report. `readSpec` gets a spec file's text, as it was at the commit that was tested,
 * from its path under tests/e2e.
 */
export function testReport(html, { commit, readSpec }) {
  const zip = html.match(/data:application\/zip;base64,([\w+/=]+)/)?.[1];
  if (!zip) throw new Error('No data in the HTML report');
  const files = unzipSync(Buffer.from(zip, 'base64'));
  const read = (name) => JSON.parse(strFromU8(files[name]));
  const report = read('report.json');

  const projects = [];
  const tests = new Map();
  const results = {};
  const blocks = [];
  const codeOf = {};
  for (const { fileName, fileId, tests: inFile } of report.files) {
    const code = testBlocks(fileName, readSpec(fileName));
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
      if (tests.has(id)) {
        tests.get(id).projects.push(project);
        continue;
      }
      const tags = [...new Set(`${describe} ${title}`.match(/@\w+/g) ?? [])];
      const line = location.line;
      tests.set(id, { id, file: fileName, line, describe, title, projects: [project], tags });
      // Tests written in a loop share one block.
      const block = code.get(line) ?? '';
      const same = blocks.indexOf(block);
      codeOf[id] = same === -1 ? blocks.push(block) - 1 : same;
    }
  }
  return {
    commit: commit.slice(0, 7),
    startedAt: new Date(report.startTime ?? report.metadata.startTime).toISOString(),
    durationMs: Math.round(report.duration),
    projects,
    tests: [...tests.values()],
    results,
    blocks,
    codeOf,
  };
}
