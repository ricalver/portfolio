// Rebuilds the runs saved in the repo for the /tests page, from this repo's real CI runs:
//   node scripts/pull-test-runs.mjs
//
// The page reads newer runs from GitHub itself. These are for runs from before CI uploaded
// `test-results`, and for when GitHub cannot be reached.
//
// Needs the GitHub CLI signed in (`gh auth status`) and develop fetched, to read code from old
// commits. GitHub deletes HTML reports after 14 days and logs after 90, so totals already saved are
// kept.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countResults, testReport } from './lib/test-report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'apps/web/lib/test-runs/saved-runs.json');
const savedReports = 3;

const run = (command, args) =>
  execFileSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function download({ databaseId, headSha }) {
  const dir = mkdtempSync(join(tmpdir(), 'test-runs-'));
  try {
    run('gh', ['run', 'download', String(databaseId), '-n', 'playwright-report', '-D', dir]);
    return testReport([readFileSync(join(dir, 'playwright-report/index.html'), 'utf8')], {
      commit: headSha,
      readSpec: (file) => run('git', ['show', `${headSha}:tests/e2e/${file}`]),
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const toMs = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };

/**
 * A run's totals from its job log, or null when no Playwright tests ran. Before ADR 0022, a pull
 * request's HTML report held only the last of its two test steps; its log has both.
 */
function logTotals({ databaseId }) {
  const { jobs } = JSON.parse(run('gh', ['run', 'view', String(databaseId), '--json', 'jobs']));
  const job = jobs.find(({ name }) => name.startsWith('Playwright'));
  if (!job || ['skipped', 'cancelled'].includes(job.conclusion)) return null;
  const path = `repos/{owner}/{repo}/actions/jobs/${job.databaseId}/logs`;
  const log = run('gh', ['api', '--allow-escape-sequences', path]);
  const totals = { passed: 0, failed: 0, skipped: 0, durationMs: 0, startedAt: '', full: false };
  let step = {};
  const finishStep = () => {
    for (const [key, value] of Object.entries(step)) totals[key] += value;
    step = {};
  };
  let inSuite = false;
  for (const row of log.split('\n')) {
    const [, time, rest] = /^(\S+) (.*)$/.exec(row.trimEnd()) ?? [];
    if (!time) continue;
    const text = rest.replace(/\u001b\[[\d;]*m/g, '');
    const command = /^##\[group\]Run (.*)$/.exec(text)?.[1];
    if (command !== undefined) {
      finishStep();
      // Not `pnpm security`: those tests are not on the page.
      inSuite = command.startsWith('pnpm e2e');
      if (inSuite) totals.startedAt ||= new Date(time).toISOString();
      if (command === 'pnpm e2e') totals.full = true;
    }
    // The summary can be printed twice, so each step's numbers are set, not added.
    const line =
      inSuite && /^ +(\d+) (passed|failed|flaky|skipped)(?: \(([\d.]+)(\w+)\))?$/.exec(text);
    if (!line) continue;
    step[line[2] === 'flaky' ? 'failed' : line[2]] = Number(line[1]);
    if (line[3]) step.durationMs = Math.round(Number(line[3]) * toMs[line[4]]);
  }
  finishStep();
  return totals.passed + totals.failed ? totals : null;
}

const listed = JSON.parse(
  run('gh', [
    ...['run', 'list', '--workflow', 'ci.yml', '--limit', '1000'],
    ...['--json', 'databaseId,number,event,conclusion,headBranch,headSha,url'],
  ]),
).filter(({ conclusion }) => ['success', 'failure'].includes(conclusion));

const history = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).history : [];
const runs = [];
for (const ciRun of listed) {
  const id = String(ciRun.databaseId);
  const branch = ciRun.headBranch;
  // Runs of develop itself, not of a pull request from it.
  const listable = branch === 'develop' && ciRun.event !== 'pull_request';
  const needsReport = listable && runs.length < savedReports;
  const known = history.some((entry) => entry.id === id);
  if (known && !needsReport) continue;
  const totals = logTotals(ciRun);
  if (!totals) {
    console.log(`Run ${ciRun.number} ran no Playwright tests`);
    continue;
  }
  const about = { id, name: `Run ${ciRun.number}`, url: ciRun.url, branch };
  // A full run's report is exact; the log rounds its time to six seconds.
  const report = totals.full ? download(ciRun) : null;
  if (needsReport && report) runs.push({ ...about, report });
  if (known) continue;
  const { startedAt, durationMs } = report ?? totals;
  const { passed, failed, skipped } = report ? countResults(report) : totals;
  const commit = ciRun.headSha.slice(0, 7);
  history.push({ ...about, commit, startedAt, durationMs, passed, failed, skipped });
}
history.sort((a, b) => a.startedAt.localeCompare(b.startedAt));

writeFileSync(out, JSON.stringify({ runs, history }));
const prettier = createRequire(import.meta.url).resolve('prettier/bin/prettier.cjs');
execFileSync(process.execPath, [prettier, '--write', out], { cwd: root, stdio: 'ignore' });
console.log(`${runs.length} reports, ${history.length} runs in the history`);
