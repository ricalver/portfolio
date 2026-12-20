// @vitest-environment node
/**
 * Unit tests for the GitHub Actions backend, against a stand-in for GitHub's API: what it sends,
 * the limits it keeps, and how it reads progress and results back. Nothing reaches GitHub.
 *
 * @packageDocumentation
 */

import { strToU8, zipSync } from 'fflate';
import { backendFromEnv } from './backend';
import { dailyRunCap, githubBackend, testList } from './github';
import { savedRuns } from './saved';
import { planRun, starterSelection } from './selection';

const latest = savedRuns.runs[0]!;
const plan = planRun(latest, starterSelection(latest));
const runUrl = 'https://github.com/ricalver/portfolio/actions/runs/900';

/** GitHub as the tests set it up. */
interface FakeGitHub {
  /** Visitor runs created today, newest first. */
  today: { status: string }[];
  /** Runs of `ci.yml`. */
  ci: { id: number; run_number: number; event: string; head_branch: string; fork?: boolean }[];
  /** Ids of runs that uploaded a report. */
  reports: number[];
  /** The visitor run's status, once started. */
  status: string;
  steps: { name: string; status: string; conclusion: string | null }[];
  down: boolean;
}

function setUp(changes: Partial<FakeGitHub> = {}, options: { branch?: string } = {}) {
  const github: FakeGitHub = {
    today: [],
    ci: [],
    reports: [],
    status: 'queued',
    steps: [],
    down: false,
    ...changes,
  };
  const calls: { method: string; path: string; body: unknown; auth: string | null }[] = [];
  const answer = (path: string, search: URLSearchParams): unknown => {
    if (path.endsWith('/dispatches')) return { workflow_run_id: 900, html_url: runUrl };
    if (path.includes('/workflows/visitor-tests.yml/runs')) {
      return { total_count: github.today.length, workflow_runs: github.today };
    }
    if (path.includes('/workflows/ci.yml/runs')) {
      expect(search.get('created')).toMatch(/^>=2026-12-\d\d$/);
      return {
        total_count: github.ci.length,
        workflow_runs: github.ci.map(({ fork, ...run }) => ({
          ...run,
          html_url: `${runUrl}${run.id}`,
          head_repository: { full_name: fork ? 'someone/portfolio' : 'ricalver/portfolio' },
        })),
      };
    }
    const artifacts = /runs\/(\d+)\/artifacts/.exec(path);
    if (artifacts) {
      const id = Number(artifacts[1]);
      const found = github.reports.includes(id);
      return { artifacts: found ? [{ id, expired: false, size_in_bytes: 1000 }] : [] };
    }
    if (path.endsWith('/jobs')) return { jobs: [{ steps: github.steps }] };
    return { status: github.status };
  };
  const backend = githubBackend({
    token: 'test-token',
    ...options,
    fetch: (input, init) => {
      const { pathname, searchParams } = new URL(String(input));
      calls.push({
        method: init?.method ?? 'GET',
        path: pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        auth: new Headers(init?.headers).get('authorization'),
      });
      if (github.down) return Promise.resolve(Response.json({ message: 'no' }, { status: 401 }));
      if (pathname.endsWith('/zip')) {
        const id = Number(/artifacts\/(\d+)/.exec(pathname)?.[1]);
        // Later ids are later runs.
        const startedAt = new Date(Date.UTC(2027, 0, 1) + id * 1000).toISOString();
        const json = JSON.stringify({ ...latest.report, startedAt });
        const zip = zipSync({ 'test-results.json': strToU8(json) });
        return Promise.resolve(
          new Response(zip.slice().buffer, { headers: { 'content-type': 'application/zip' } }),
        );
      }
      return Promise.resolve(Response.json(answer(pathname, searchParams)));
    },
  });
  return { github, calls, backend };
}

describe('GitHub Actions backend', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-20T12:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts the visitor workflow on develop with the picked tests', async () => {
    const { backend, calls } = setUp();
    expect(await backend.start(plan)).toEqual({ status: 'started', id: '900', url: runUrl });
    const dispatch = calls.find((call) => call.method === 'POST');
    expect(dispatch?.path).toBe(
      '/repos/ricalver/portfolio/actions/workflows/visitor-tests.yml/dispatches',
    );
    expect(dispatch?.auth).toContain('test-token');
    expect(dispatch?.body).toEqual({
      ref: 'develop',
      inputs: { tests: testList(plan), projects: 'chromium' },
      return_run_details: true,
    });
  });

  it('can test another branch, for trying changes on a local server', async () => {
    const { backend, calls } = setUp({}, { branch: 'feature/x' });
    await backend.start(plan);
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({ ref: 'feature/x' });
    expect(backend.branch).toBe('feature/x');
  });

  it('lists tests the way Playwright does, one per line', () => {
    const lines = testList(plan).split('\n');
    expect(lines).toHaveLength(plan.tests.length);
    expect(lines).toContain('site/photo.spec.ts › profile photo › is a circle');
  });

  it('runs one at a time', async () => {
    const { backend, calls } = setUp({ today: [{ status: 'in_progress' }] });
    expect(await backend.start(plan)).toEqual({ status: 'busy' });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('starts one run when two visitors press at once, and before GitHub lists the first', async () => {
    const { backend } = setUp();
    const both = await Promise.all([backend.start(plan), backend.start(plan)]);
    expect(both.map(({ status }) => status)).toEqual(['started', 'busy']);
    expect(await backend.start(plan)).toEqual({ status: 'busy' });
  });

  it('stops at the daily cap', async () => {
    const { backend, calls } = setUp({
      today: Array.from({ length: dailyRunCap }, () => ({ status: 'completed' })),
    });
    expect(await backend.start(plan)).toEqual({ status: 'daily-limit' });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('can start again after GitHub refused', async () => {
    const { backend, github } = setUp({ down: true });
    await expect(backend.start(plan)).rejects.toThrow();
    github.down = false;
    expect(await backend.start(plan)).toMatchObject({ status: 'started' });
  });

  it('follows a run from queued to its results', async () => {
    const { backend, github } = setUp();
    await backend.start(plan);
    expect(await backend.progress('900')).toEqual({ status: 'queued', steps: [] });

    github.status = 'in_progress';
    github.steps = [
      { name: 'Build the site', status: 'completed', conclusion: 'success' },
      { name: 'Run the tests', status: 'in_progress', conclusion: null },
      { name: 'Upload the results', status: 'queued', conclusion: null },
      { name: 'Post Get the code', status: 'queued', conclusion: null },
    ];
    vi.advanceTimersByTime(5000);
    expect(await backend.progress('900')).toEqual({
      status: 'running',
      steps: [
        { name: 'Build the site', state: 'passed' },
        { name: 'Run the tests', state: 'running' },
        { name: 'Upload the results', state: 'waiting' },
      ],
    });

    github.status = 'completed';
    github.reports = [900];
    vi.advanceTimersByTime(5000);
    const done = await backend.progress('900');
    expect(done).toMatchObject({ status: 'done', run: { id: '900', url: runUrl } });
    expect(done?.run?.report.tests).toEqual(latest.report.tests);
  });

  it('says so when a run ends with no report', async () => {
    const { backend } = setUp({ status: 'completed' });
    await backend.start(plan);
    vi.advanceTimersByTime(5000);
    expect(await backend.progress('900')).toMatchObject({ status: 'failed' });
  });

  it('asks GitHub once however many pages poll', async () => {
    const { backend, calls } = setUp({ status: 'in_progress' });
    await backend.start(plan);
    vi.advanceTimersByTime(5000);
    const before = calls.length;
    await Promise.all([backend.progress('900'), backend.progress('900'), backend.progress('900')]);
    expect(calls.length - before).toBe(2);
  });

  it('answers nothing for runs it does not know, without asking GitHub', async () => {
    const { backend, calls } = setUp();
    expect(await backend.progress('12345')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('lists newer runs of develop, charts those of every branch, and skips forks', async () => {
    const { backend, calls } = setUp({
      ci: [
        { id: 34, run_number: 104, event: 'pull_request', head_branch: 'develop', fork: true },
        { id: 33, run_number: 103, event: 'workflow_dispatch', head_branch: 'develop' },
        { id: 32, run_number: 102, event: 'pull_request', head_branch: 'feature/x' },
        { id: 31, run_number: 101, event: 'push', head_branch: 'develop' },
        { id: 30, run_number: 100, event: 'workflow_dispatch', head_branch: 'develop' },
      ],
      reports: [30, 32, 33, 34],
    });
    const { runs, history } = await backend.list();
    expect(runs.map(({ name }) => name)).toEqual(['Run 103', 'Run 100', latest.name]);
    expect(history.slice(-3).map(({ name }) => name)).toEqual(['Run 100', 'Run 102', 'Run 103']);
    expect(history).toHaveLength(savedRuns.history.length + 3);

    const asked = calls.length;
    await backend.list();
    expect(calls).toHaveLength(asked);
  });

  it('shows the saved runs when GitHub does not answer', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { backend } = setUp({ down: true });
    expect(await backend.list()).toEqual(savedRuns);
    expect(logged).toHaveBeenCalled();
  });
});

describe('backendFromEnv', () => {
  it.each([
    [{ NODE_ENV: 'production', TEST_RUNS_TOKEN: 'x' }, 'github'],
    [{ NODE_ENV: 'production', TEST_RUNS_TOKEN: 'x', TEST_RUNS: 'simulate' }, 'simulated'],
    [{ NODE_ENV: 'production', TEST_RUNS_TOKEN: ' ' }, 'off'],
    [{ NODE_ENV: 'development' }, 'simulated'],
  ] as const)('%o is %s', (env, mode) => {
    expect(backendFromEnv(env).mode).toBe(mode);
  });

  it('waits ten seconds between local runs, and tests the branch in TEST_RUNS_REF', () => {
    const env = { TEST_RUNS_TOKEN: 'x', TEST_RUNS_REF: 'feature/x' };
    const local = backendFromEnv({ ...env, NODE_ENV: 'development' });
    expect(local).toMatchObject({ mode: 'github', branch: 'feature/x', waitSeconds: 10 });
    const live = backendFromEnv({ TEST_RUNS_TOKEN: 'x', NODE_ENV: 'production' });
    expect(live).toMatchObject({ branch: 'develop', waitSeconds: 600 });
  });

  it('starts nothing when off, but still shows the saved runs and their code', async () => {
    const off = backendFromEnv({ NODE_ENV: 'production' });
    await expect(off.start(plan)).rejects.toThrow('TEST_RUNS_TOKEN');
    expect(await off.list()).toEqual(savedRuns);
    expect(await off.progress(latest.id)).toMatchObject({ status: 'done', run: latest });
    expect(await off.progress('nope')).toBeNull();
  });
});
