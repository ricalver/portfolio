// Rebuilds the runs saved in the repo for the /tests page, from this repo's real CI runs:
//   node scripts/pull-test-runs.mjs
//
// The page reads newer runs from GitHub itself. These are for runs from before CI uploaded
// `test-results`, and for when GitHub cannot be reached.
//
// Needs the GitHub CLI signed in. GitHub deletes HTML reports after 14 days, and
// logs and `test-results` after 90, so runs already saved are kept.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countResults, testReport } from './lib/test-report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'apps/web/lib/test-runs/saved-runs.json');

const run = (command, args) =>
  execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // What fails is handled below, and gh explains itself at length.
    stdio: ['ignore', 'pipe', 'pipe'],
  });

/** Makes sure git has a commit, also one whose branch is gone, and says whether it does. */
function hasCommit(sha) {
  for (const args of [
    ['cat-file', '-e', `${sha}^{commit}`],
    ['fetch', '--quiet', 'origin', sha],
  ]) {
    try {
      run('git', args);
      return true;
    } catch {
      // Not here; GitHub may still have it.
    }
  }
  return false;
}

/** One of a run's artifacts as a folder, or null when GitHub does not have it. */
function withArtifact({ databaseId }, name, read) {
  const dir = mkdtempSync(join(tmpdir(), 'test-runs-'));
  try {
    run('gh', ['run', 'download', String(databaseId), '-n', name, '-D', dir]);
    return read(dir);
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A run's small report: the one it uploaded, or one made from its HTML report. */
function download(ciRun) {
  const { headSha } = ciRun;
  return (
    withArtifact(ciRun, 'test-results', (dir) =>
      JSON.parse(readFileSync(join(dir, 'test-results.json'), 'utf8')),
    ) ??
    (hasCommit(headSha)
      ? withArtifact(ciRun, 'playwright-report', (dir) =>
          testReport([readFileSync(join(dir, 'playwright-report/index.html'), 'utf8')], {
            commit: headSha,
            readSpec: (file) => run('git', ['show', `${headSha}:tests/e2e/${file}`]),
          }),
        )
      : null)
  );
}

/** Whether a run is from before ADR 0022, when CI's reports could miss a test step. */
const oldReport = ({ startedAt }) => startedAt < '2026-12-20';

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
  const totals = { passed: 0, failed: 0, skipped: 0, durationMs: 0, startedAt: '' };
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

/** Every finished run of a workflow, but those of forks, as the page lists them. */
function list(workflow) {
  const runs = [];
  for (let page = 1; ; page += 1) {
    const query = `status=completed&per_page=100&page=${page}`;
    const path = `repos/{owner}/{repo}/actions/workflows/${workflow}/runs?${query}`;
    const { workflow_runs: found } = JSON.parse(run('gh', ['api', path]));
    runs.push(...found);
    if (found.length < 100) break;
  }
  return runs
    .filter((each) => each.head_repository?.full_name === each.repository.full_name)
    .map((each) => ({
      databaseId: each.id,
      number: each.run_number,
      conclusion: each.conclusion,
      headBranch: each.head_branch,
      headSha: each.head_sha,
      url: each.html_url,
      startedAt: new Date(each.created_at).toISOString(),
    }));
}

// Every report holds much the same tests and code, so the file lists each of those once.
const saved = existsSync(out)
  ? JSON.parse(readFileSync(out, 'utf8'))
  : { history: [], tests: [], blocks: [], reports: {} };
const testIndex = new Map(saved.tests.map((test, index) => [JSON.stringify(test), index]));
const blockIndex = new Map(saved.blocks.map((block, index) => [block, index]));
function indexOf(index, all, key, value) {
  if (!index.has(key)) index.set(key, all.push(value) - 1);
  return index.get(key);
}
const pack = ({ projects, tests, results, blocks, codeOf, logs }) => ({
  projects,
  ...(logs && Object.keys(logs).length > 0 ? { logs } : {}),
  tests: tests.map((test) => [
    indexOf(testIndex, saved.tests, JSON.stringify(test), test),
    indexOf(blockIndex, saved.blocks, blocks[codeOf[test.id]], blocks[codeOf[test.id]]),
    results[test.id],
  ]),
});

// Asked before listing, so a run that finishes meanwhile is not claimed to be here.
saved.checkedAt = new Date().toISOString();
for (const [workflow, prefix] of [
  ['ci.yml', 'Run'],
  ['visitor-tests.yml', 'Visitor run'],
]) {
  for (const ciRun of list(workflow)) {
    const id = String(ciRun.databaseId);
    const { startedAt, conclusion } = ciRun;
    const known = saved.history.find((entry) => entry.id === id);
    if (known) {
      Object.assign(known, { startedAt, conclusion });
      continue;
    }
    const entry = {
      ...{ id, name: `${prefix} ${ciRun.number}`, url: ciRun.url, branch: ciRun.headBranch },
      ...{ commit: ciRun.headSha.slice(0, 7), startedAt, conclusion },
      ...{ durationMs: 0, passed: 0, failed: 0, skipped: 0 },
    };
    saved.history.push(entry);
    // Only a run that finished has results.
    if (!['success', 'failure'].includes(conclusion)) continue;
    const report = download(ciRun);
    const inReport = report && countResults(report);
    // A visitor run has one test step and always a report; CI's older reports can miss a step.
    const totals =
      inReport && !oldReport(ciRun)
        ? { ...report, ...inReport }
        : workflow === 'ci.yml'
          ? logTotals(ciRun)
          : null;
    if (!totals || totals.passed + totals.failed === 0) {
      console.log(`${entry.name} ran no tests the page shows`);
      continue;
    }
    const complete =
      report && ['passed', 'failed', 'skipped'].every((key) => inReport[key] === totals[key]);
    if (complete) saved.reports[id] = pack(report);
    else console.log(`${entry.name} has totals but no complete report`);
    // The report is exact; the log rounds its time to six seconds.
    const { passed, failed, skipped } = totals;
    const { durationMs } = complete ? report : totals;
    Object.assign(entry, { durationMs, passed, failed, skipped });
    if (report) Object.assign(entry, { commit: report.commit.slice(0, 7) });
    if (report?.branch) Object.assign(entry, { branch: report.branch });
  }
}
saved.history.sort((a, b) => a.startedAt.localeCompare(b.startedAt));

// A pull request's run also has tests that only its base had, and git no longer has that merge. Their
// code comes from the next run that has it.
const codeOfTest = new Map();
for (const { id } of saved.history.toReversed()) {
  for (const test of saved.reports[id]?.tests ?? []) {
    const testId = saved.tests[test[0]].id;
    if (saved.blocks[test[1]]) codeOfTest.set(testId, test[1]);
    else test[1] = codeOfTest.get(testId) ?? test[1];
  }
}

// Visitors pick from the tests of the live version: those in the newest full run of a commit that
// is on main. The release branch itself only adds the version number.
run('git', ['fetch', '--quiet', 'origin', 'main']);
const released = new Set(
  run('git', ['rev-list', 'origin/main'])
    .split('\n')
    .map((sha) => sha.slice(0, 7)),
);
const isFull = ({ projects }) => projects.includes('webkit') && projects.includes('visual-desktop');
saved.live = saved.history.findLast(
  ({ id, commit }) => released.has(commit) && saved.reports[id] && isFull(saved.reports[id]),
).id;

// Logs are big, so only the newest full run, which local servers replay, keeps them.
const replayed = saved.history.findLast(({ id }) => saved.reports[id] && isFull(saved.reports[id]));
for (const [id, report] of Object.entries(saved.reports)) {
  if (id !== replayed?.id) delete report.logs;
}

const { live, checkedAt, history, reports, tests, blocks } = saved;
// One line per part, so a diff shows which parts changed.
const parts = Object.entries({ live, checkedAt, history, reports, tests, blocks }).map(
  ([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`,
);
writeFileSync(out, `{\n${parts.join(',\n')}\n}\n`);
const { name: liveName } = history.find(({ id }) => id === live);
console.log(
  `${history.length} runs, ${Object.keys(reports).length} with a report; live: ${liveName}`,
);
