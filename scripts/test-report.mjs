// Writes test-results.json from the Playwright HTML reports of the run that just finished:
//   node scripts/test-report.mjs
//
// CI uploads the file as the `test-results` artifact, and the /tests page reads it from there.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { testReport } from './lib/test-report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const e2e = `${root}tests/e2e`;
const commit =
  process.env.GITHUB_SHA ??
  execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
// A pull request's smoke tests have a report of their own, next to its changed specs'.
const htmls = ['smoke-report', 'playwright-report']
  .map((dir) => `${e2e}/${dir}/index.html`)
  .filter((path) => existsSync(path))
  .map((path) => readFileSync(path, 'utf8'));
if (htmls.length === 0) {
  console.log('No Playwright report: the tests did not run.');
  process.exit();
}
const report = testReport(htmls, {
  commit,
  readSpec: (file) => readFileSync(`${e2e}/${file}`, 'utf8'),
});
writeFileSync(`${root}test-results.json`, JSON.stringify(report));
console.log(`test-results.json: ${report.tests.length} tests in ${report.projects.join(', ')}`);
