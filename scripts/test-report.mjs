// Writes test-results.json from the Playwright HTML report of the run that just finished:
//   node scripts/test-report.mjs
//
// CI uploads the file as the `test-results` artifact, and the /tests page reads it from there.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { testReport } from './lib/test-report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const e2e = `${root}tests/e2e`;
const commit =
  process.env.GITHUB_SHA ??
  execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
const report = testReport(readFileSync(`${e2e}/playwright-report/index.html`, 'utf8'), {
  commit,
  readSpec: (file) => readFileSync(`${e2e}/${file}`, 'utf8'),
});
writeFileSync(`${root}test-results.json`, JSON.stringify(report));
console.log(`test-results.json: ${report.tests.length} tests in ${report.projects.join(', ')}`);
