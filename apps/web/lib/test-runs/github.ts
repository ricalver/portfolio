/**
 * Runs tests on GitHub Actions and reads the results back, with the server's own token. Visitors'
 * browsers never talk to GitHub (ADR 0022).
 *
 * @packageDocumentation
 */

import { Octokit } from '@octokit/rest';
import { strFromU8, unzipSync } from 'fflate';
import type { TestRunsBackend } from './backend';
import {
  maxRuns,
  reportSchema,
  runTotals,
  shownBranch,
  type FullRun,
  type HistoryEntry,
  type Report,
  type RunProgress,
  type RunStep,
} from './model';
import { savedRuns } from './saved';
import type { Plan } from './selection';

const repo = { owner: 'ricalver', repo: 'portfolio' };

/** The workflow visitors' runs use. */
export const visitorWorkflow = 'visitor-tests.yml';

/** The artifact each run's report is in. */
const artifactName = 'test-results';

/** The most visitor runs started per UTC day, over all visitors. */
export const dailyRunCap = 20;

/** How long one visitor waits between runs, in seconds. */
export const visitorWaitSeconds = 600;

/** The largest report accepted, zipped. A full run's is well under 100 KB. */
const maxArtifactBytes = 5 * 1024 * 1024;

/** How long the list of CI runs is reused before asking GitHub again. */
const listMs = 5 * 60_000;

/** How long a run's progress is reused, however many pages ask. */
const progressMs = 4000;

/** How long a page waits for GitHub's list before it shows what the server already has. */
const patienceMs = 3000;

/**
 * The picked tests as `playwright test --test-list` reads them, one per line.
 *
 * @param plan - What to run.
 */
export function testList(plan: Plan): string {
  return plan.tests
    .map((test) => [test.file, test.describe, test.title].filter(Boolean).join(' › '))
    .join('\n');
}

function stepState(status: string, conclusion: string | null): RunStep['state'] {
  if (status === 'in_progress') return 'running';
  if (status !== 'completed') return 'waiting';
  if (conclusion === 'success') return 'passed';
  return conclusion === 'skipped' ? 'skipped' : 'failed';
}

const ended = ({ status }: RunProgress) => status === 'done' || status === 'failed';

/**
 * A backend on GitHub Actions.
 *
 * @param options - The token, which needs "Actions: read and write" on this repo and nothing
 * else; the branch visitors' runs test; how long each visitor waits between runs; and a stand-in
 * for `fetch` in tests.
 */
export function githubBackend(options: {
  token: string;
  branch?: string;
  waitSeconds?: number;
  fetch?: typeof globalThis.fetch;
}): TestRunsBackend {
  const { branch = shownBranch, waitSeconds = visitorWaitSeconds } = options;
  const { rest, request } = new Octokit({
    auth: options.token,
    request: {
      // Never through Next's data cache, and never waiting forever.
      fetch: (url: string, init?: RequestInit) =>
        (options.fetch ?? globalThis.fetch)(url, {
          ...init,
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        }),
    },
  });
  const { actions } = rest;

  /** Runs visitors started here, with their last known progress. */
  const started = new Map<string, { url: string; checkedAt: number; progress: RunProgress }>();
  /** CI runs newer than the saved ones; null for a run with no report. */
  const ciRuns = new Map<string, HistoryEntry | null>();
  /** Those of them the page lists: full runs of develop, with their reports. */
  const listedRuns = new Map<string, FullRun>();
  let listedAt = 0;
  let listing: Promise<void> | undefined;
  let starting = false;

  /** The run's report, or null when it uploaded none. */
  async function readReport(runId: number): Promise<Report | null> {
    const { data } = await actions.listWorkflowRunArtifacts({
      ...repo,
      run_id: runId,
      name: artifactName,
    });
    const artifact = data.artifacts.find((item) => !item.expired);
    if (!artifact || artifact.size_in_bytes > maxArtifactBytes) return null;
    const zip = await actions.downloadArtifact({
      ...repo,
      artifact_id: artifact.id,
      archive_format: 'zip',
    });
    const json = unzipSync(new Uint8Array(zip.data as ArrayBuffer))[`${artifactName}.json`];
    return json ? reportSchema.parse(JSON.parse(strFromU8(json))) : null;
  }

  async function refreshList(): Promise<void> {
    const { data } = await actions.listWorkflowRuns({
      ...repo,
      workflow_id: 'ci.yml',
      status: 'completed',
      // Runs finish out of order, so look back a little past the newest saved one.
      created: `>=${savedRuns.history.at(-1)?.startedAt.slice(0, 10) ?? '2026-12-15'}`,
      per_page: 100,
    });
    for (const run of data.workflow_runs) {
      const id = String(run.id);
      if (ciRuns.has(id) || savedRuns.history.some((saved) => saved.id === id)) continue;
      // A pull request from a fork could upload anything under this name.
      if (run.head_repository?.full_name !== `${repo.owner}/${repo.repo}`) continue;
      const report = await readReport(run.id);
      const found = report && {
        id,
        name: `Run ${run.run_number}`,
        url: run.html_url,
        branch: run.head_branch ?? '',
        report,
      };
      ciRuns.set(id, found && runTotals(found));
      // Runs of develop itself, which are full, not of a pull request from it.
      if (found?.branch === shownBranch && run.event !== 'pull_request') listedRuns.set(id, found);
    }
  }

  async function readProgress(id: string, url: string): Promise<RunProgress> {
    const runId = Number(id);
    const [{ data: run }, { data: jobs }] = await Promise.all([
      actions.getWorkflowRun({ ...repo, run_id: runId }),
      actions.listJobsForWorkflowRun({ ...repo, run_id: runId }),
    ]);
    const steps = (jobs.jobs[0]?.steps ?? [])
      .filter((step) => !/^(Post |Complete job)/.test(step.name))
      .map(({ name, status, conclusion }) => ({ name, state: stepState(status, conclusion) }));
    if (run.status !== 'completed') return { status: steps.length ? 'running' : 'queued', steps };
    const report = await readReport(runId);
    if (!report) return { status: 'failed', steps };
    return { status: 'done', steps, run: { id, name: 'Visitor run', url, branch, report } };
  }

  return {
    mode: 'github',
    branch,
    waitSeconds,

    async list() {
      if (Date.now() - listedAt > listMs) {
        listing ??= refreshList()
          .catch((error: unknown) => console.error('Could not list CI runs:', error))
          .finally(() => {
            listedAt = Date.now();
            listing = undefined;
          });
        await Promise.race([listing, new Promise((resolve) => setTimeout(resolve, patienceMs))]);
      }
      const newest = [...listedRuns.values()].sort((a, b) =>
        b.report.startedAt.localeCompare(a.report.startedAt),
      );
      const newer = [...ciRuns.values()].filter((run) => run !== null);
      return {
        runs: [...newest, ...savedRuns.runs].slice(0, maxRuns),
        history: [...savedRuns.history, ...newer].sort((a, b) =>
          a.startedAt.localeCompare(b.startedAt),
        ),
      };
    },

    async start(plan) {
      // Two requests at once would both see no run going.
      if (starting) return { status: 'busy' };
      starting = true;
      try {
        // GitHub is asked rather than counted here, so a restarted server keeps to the limits.
        const { data: today } = await actions.listWorkflowRuns({
          ...repo,
          workflow_id: visitorWorkflow,
          created: `>=${new Date().toISOString().slice(0, 10)}`,
          per_page: dailyRunCap,
        });
        // A run just started may not be in GitHub's list yet.
        const going = [...started.values()].some(
          (run) => !ended(run.progress) && Date.now() - run.checkedAt < 60_000,
        );
        if (going || today.workflow_runs.some((run) => run.status !== 'completed')) {
          return { status: 'busy' };
        }
        if (today.total_count >= dailyRunCap) return { status: 'daily-limit' };

        const { data } = await request(
          'POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches',
          {
            ...repo,
            workflow_id: visitorWorkflow,
            ref: branch,
            inputs: { tests: testList(plan), projects: plan.projects.join(' ') },
            return_run_details: true,
          },
        );
        const { workflow_run_id: runId, html_url: url } = data as unknown as {
          workflow_run_id: number;
          html_url: string;
        };
        const id = String(runId);
        started.set(id, { url, checkedAt: Date.now(), progress: { status: 'queued', steps: [] } });
        return { status: 'started', id, url };
      } finally {
        starting = false;
      }
    },

    async progress(id) {
      const listed = listedRuns.get(id) ?? savedRuns.runs.find((run) => run.id === id);
      if (listed) return { status: 'done', steps: [], run: listed };
      const known = started.get(id);
      if (!known) return null;
      if (!ended(known.progress) && Date.now() - known.checkedAt > progressMs) {
        known.checkedAt = Date.now();
        known.progress = await readProgress(id, known.url);
      }
      return known.progress;
    },
  };
}
