// Writes playwright-results.json from the Playwright HTML reports of the run that just finished:
//   node scripts/test-report.mjs [checkout]
//
// `checkout` is the copy of the repo that ran the tests, this one by default. TESTED_BRANCH names its
// branch, for runs that GitHub lists under another.
//
// CI joins it with the telephony results (join-results.mjs) in the `test-results` artifact, which the
// /tests page reads.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testReport } from './lib/test-report.mjs';

const root = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url));
const e2e = join(root, 'tests/e2e');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
const branch = process.env.TESTED_BRANCH;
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
writeFileSync(
  join(root, 'playwright-results.json'),
  JSON.stringify({ ...report, ...(branch && { branch }) }),
);
console.log(
  `playwright-results.json: ${report.tests.length} tests in ${report.projects.join(', ')}`,
);
