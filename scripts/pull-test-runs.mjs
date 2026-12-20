// Rebuilds the runs saved in the repo for the /tests page, from this repo's real CI runs:
//   node scripts/pull-test-runs.mjs
//
// The page reads newer runs from GitHub itself. These are for runs from before CI uploaded
// `test-results`, and for when GitHub cannot be reached.
//
// Needs the GitHub CLI signed in (`gh auth status`) and develop fetched, to read code from old
// commits. GitHub deletes the HTML reports after 14 days, so totals already saved are kept.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testReport } from './lib/test-report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'apps/web/lib/test-runs/saved-runs.json');
const savedReports = 3;

const run = (command, args) =>
  execFileSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function download({ databaseId, headSha }) {
  const dir = mkdtempSync(join(tmpdir(), 'test-runs-'));
  try {
    run('gh', ['run', 'download', String(databaseId), '-n', 'playwright-report', '-D', dir]);
    return testReport(readFileSync(join(dir, 'playwright-report/index.html'), 'utf8'), {
      commit: headSha,
      readSpec: (file) => run('git', ['show', `${headSha}:tests/e2e/${file}`]),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const listed = JSON.parse(
  run('gh', [
    ...['run', 'list', '--workflow', 'ci.yml', '--branch', 'develop', '--limit', '50'],
    ...['--json', 'databaseId,number,event,conclusion,headSha,url'],
  ]),
).filter(
  // Finished runs of develop itself, not of a pull request from it.
  ({ event, conclusion }) =>
    ['push', 'workflow_dispatch'].includes(event) && ['success', 'failure'].includes(conclusion),
);

const history = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).history : [];
const runs = [];
for (const ciRun of listed) {
  const id = String(ciRun.databaseId);
  if (runs.length === savedReports && history.some((entry) => entry.id === id)) continue;
  try {
    const report = download(ciRun);
    const about = { id, name: `Run ${ciRun.number}`, url: ciRun.url };
    if (runs.length < savedReports) runs.push({ ...about, report });
    if (history.some((entry) => entry.id === id)) continue;
    const statuses = Object.values(report.results).flatMap((byProject) =>
      Object.values(byProject).map(([status]) => status),
    );
    const count = (wanted) => statuses.filter((status) => status === wanted).length;
    const { commit, startedAt, durationMs } = report;
    history.push({
      ...about,
      ...{ commit, startedAt, durationMs },
      ...{ passed: count('passed'), failed: count('failed'), skipped: count('skipped') },
    });
  } catch (error) {
    // A run that failed before the tests has no report; say so and leave it out.
    console.warn(`Skipped run ${ciRun.number}: ${error.message.split('\n')[0]}`);
  }
}
history.sort((a, b) => a.startedAt.localeCompare(b.startedAt));

writeFileSync(out, JSON.stringify({ runs, history }));
const prettier = createRequire(import.meta.url).resolve('prettier/bin/prettier.cjs');
execFileSync(process.execPath, [prettier, '--write', out], { cwd: root, stdio: 'ignore' });
console.log(`${runs.length} reports, ${history.length} runs in the history`);
