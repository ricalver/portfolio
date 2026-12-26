// @vitest-environment node
/**
 * Unit tests for the GitHub Actions backend, against a stand-in for GitHub's API: what it sends,
 * the limits it keeps, and how it reads progress and results back. Nothing reaches GitHub.
 *
 * @packageDocumentation
 */

import { strToU8, zipSync } from 'fflate';
import { backendFromEnv } from '@/lib/test-runs/backend';
import { dailyRunCap, githubBackend, testList } from '@/lib/test-runs/github';
import { savedRuns } from '@/lib/test-runs/saved';
import { planRun, starterSelection } from '@/lib/test-runs/selection';
import { callTest, runWithCalls } from '@portfolio/web-tests/fixtures/telephony-run';

const latest = savedRuns.live;
const plan = planRun(latest, starterSelection(latest));
const endedAt = '2026-12-20T12:00:05Z';
const runUrl = 'https://github.com/ricalver/portfolio/actions/runs/900';

/** GitHub as the tests set it up. */
interface FakeGitHub {
  /** Visitor runs created today, newest first. */
  today: { status: string; id?: number; html_url?: string }[];
  /** Runs of `ci.yml`. */
  ci: {
    id: number;
    run_number: number;
    event: string;
    head_branch: string;
    conclusion?: string;
    fork?: boolean;
  }[];
  /** Ids of runs that uploaded a report. */
  reports: number[];
  /** Finished visitor runs. */
  visits: { id: number; run_number: number }[];
  /** Commits on `main`, besides the saved ones. */
  released: string[];
  /** The visitor run's status, once started. */
  status: string;
  steps: { name: string; status: string; conclusion: string | null }[];
  down: boolean;
  /** Zips reports without compressing them, which is slow, for a test that reads many. */
  stored: boolean;
}

/** When GitHub created a run. Later ids are later runs. */
const createdAt = (id: number) => new Date(Date.UTC(2027, 0, 1) + id * 1000).toISOString();

function setUp(
  changes: Partial<FakeGitHub> = {},
  options: Pick<Parameters<typeof githubBackend>[0], 'workflowRef' | 'limits'> = {},
) {
  const github: FakeGitHub = {
    today: [],
    ci: [],
    reports: [],
    visits: [],
    released: [],
    status: 'queued',
    steps: [],
    down: false,
    stored: false,
    ...changes,
  };
  const calls: { method: string; path: string; body: unknown; auth: string | null }[] = [];
  const answer = (path: string, search: URLSearchParams): unknown => {
    if (path.endsWith('/dispatches')) return { workflow_run_id: 900, html_url: runUrl };
    const compared = /compare\/(\w+)\.\.\.main$/.exec(path);
    if (compared) {
      return { status: github.released.includes(compared[1]!) ? 'ahead' : 'diverged' };
    }
    if (path.includes('/workflows/visitor-tests.yml/runs') && search.get('status')) {
      return {
        total_count: github.visits.length,
        workflow_runs: github.visits.map((run) => ({
          ...{ conclusion: 'success', ...run },
          ...{ head_sha: `c${run.id}`, created_at: createdAt(run.id) },
          html_url: `${runUrl}${run.id}`,
          head_branch: 'feature/x',
          head_repository: { full_name: 'ricalver/portfolio' },
        })),
      };
    }
    if (path.includes('/workflows/visitor-tests.yml/runs')) {
      return { total_count: github.today.length, workflow_runs: github.today };
    }
    if (path.includes('/workflows/ci.yml/runs')) {
      expect(search.get('created')).toMatch(/^>=2026-12-\d\d$/);
      return {
        total_count: github.ci.length,
        workflow_runs: github.ci.map(({ fork, ...run }) => ({
          ...{ conclusion: 'success', ...run },
          ...{ head_sha: `c${run.id}`, created_at: createdAt(run.id) },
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
    return {
      ...{ id: 900, status: github.status, conclusion: 'success', run_number: 12 },
      ...{ head_branch: 'feature/x', head_sha: 'c900', created_at: createdAt(900) },
      updated_at: endedAt,
    };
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
        const visit = github.visits.some((run) => run.id === id);
        const json = JSON.stringify({
          ...latest.report,
          ...(visit ? { branch: 'main', projects: ['chromium'] } : {}),
          commit: `c${id}`,
          startedAt: createdAt(id),
        });
        const zip = zipSync(
          { 'test-results.json': strToU8(json) },
          { level: github.stored ? 0 : 6 },
        );
        return Promise.resolve(
          new Response(zip.slice().buffer, { headers: { 'content-type': 'application/zip' } }),
        );
      }
      const body = answer(pathname, searchParams) as { workflow_runs?: unknown[] };
      // As GitHub does: a page at a time, with a link to the next one.
      const perPage = Number(searchParams.get('per_page') ?? 30);
      const page = Number(searchParams.get('page') ?? 1);
      const headers = new Headers();
      if (body.workflow_runs && body.workflow_runs.length > page * perPage) {
        const next = new URL(String(input));
        next.searchParams.set('page', String(page + 1));
        headers.set('link', `<${next.href}>; rel="next"`);
      }
      body.workflow_runs &&= body.workflow_runs.slice((page - 1) * perPage, page * perPage);
      const response = Response.json(body, { headers });
      Object.defineProperty(response, 'url', { value: String(input) });
      return Promise.resolve(response);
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

  it('starts the visitor workflow on main with the picked tests', async () => {
    const { backend, calls } = setUp();
    expect(await backend.start(plan)).toEqual({ status: 'started', id: '900', url: runUrl });
    const dispatch = calls.find((call) => call.method === 'POST');
    expect(dispatch?.path).toBe(
      '/repos/ricalver/portfolio/actions/workflows/visitor-tests.yml/dispatches',
    );
    expect(dispatch?.auth).toContain('test-token');
    expect(dispatch?.body).toEqual({
      ref: 'main',
      inputs: { tests: testList(plan), projects: 'chromium' },
      return_run_details: true,
    });
  });

  it('sends telephony tests apart from the Playwright ones, as pytest names them', async () => {
    const { backend, calls } = setUp();
    const mixed = planRun(runWithCalls, {
      testIds: new Set([callTest.id, ...plan.tests.map(({ id }) => id)]),
      projects: new Set(['chromium']),
    });
    await backend.start(mixed);
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
      inputs: {
        tests: testList(plan),
        projects: 'chromium',
        telephony: `tests/telephony/ivr/test_ivr.py::${callTest.title}`,
      },
    });
  });

  it('can use the workflow of another branch, but still says it tests main', async () => {
    const { backend, calls } = setUp({}, { workflowRef: 'feature/x' });
    await backend.start(plan);
    expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({ ref: 'feature/x' });
    expect(backend.branch).toBe('main');
  });

  it('has the tests to pick from at once, without asking GitHub', () => {
    const { backend, calls } = setUp();
    expect(backend.latest()).toBe(savedRuns.live);
    expect(calls).toEqual([]);
  });

  it('lists tests the way Playwright does, one per line', () => {
    const lines = testList(plan).split('\n');
    expect(lines).toHaveLength(plan.tests.length);
    expect(lines).toContain('site/photo.spec.ts › profile photo › is a circle');
  });

  it('runs one at a time, and says which run is going so it can be followed', async () => {
    // As after a restart: GitHub knows the run, and this server did not start it.
    const { backend, calls } = setUp({
      today: [{ id: 900, html_url: runUrl, status: 'in_progress' }],
      status: 'in_progress',
      steps: [{ name: 'Build the site', status: 'in_progress', conclusion: null }],
    });
    expect(await backend.start(plan)).toEqual({ status: 'busy', id: '900', url: runUrl });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    vi.advanceTimersByTime(5000);
    expect(await backend.progress('900')).toEqual({
      status: 'running',
      steps: [{ name: 'Build the site', state: 'running' }],
    });
    // Asking again keeps what is known of it.
    await backend.start(plan);
    expect(await backend.progress('900')).toMatchObject({ status: 'running' });
  });

  it('starts one run when two visitors press at once, and before GitHub lists the first', async () => {
    const { backend } = setUp();
    const both = await Promise.all([backend.start(plan), backend.start(plan)]);
    const busy = { status: 'busy', id: '900', url: runUrl };
    expect(both).toEqual([{ ...busy, status: 'started' }, busy]);
    expect(await backend.start(plan)).toEqual(busy);
  });

  it('names no run when the one being started fails', async () => {
    const { backend } = setUp({ down: true });
    const [first, second] = await Promise.allSettled([backend.start(plan), backend.start(plan)]);
    expect(first.status).toBe('rejected');
    expect(second).toMatchObject({ status: 'fulfilled', value: { status: 'busy' } });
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
    expect(done).toMatchObject({ status: 'done', endedAt, run: { id: '900', url: runUrl } });
    expect(done?.run?.report.tests).toEqual(latest.report.tests);
    // Listed for every visitor from now on, without waiting for the next look at GitHub.
    expect((await backend.list()).history.at(-1)).toMatchObject({
      id: '900',
      name: 'Visitor run 12',
      detailed: true,
    });
  });

  it('says so when a run ends with no report', async () => {
    const { backend } = setUp({ status: 'completed' });
    await backend.start(plan);
    vi.advanceTimersByTime(5000);
    expect(await backend.progress('900')).toMatchObject({ status: 'failed', endedAt });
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

  it('lists every newer run, with results or without, and skips forks', async () => {
    const { backend, calls } = setUp({
      ci: [
        { id: 34, run_number: 104, event: 'pull_request', head_branch: 'develop', fork: true },
        { id: 33, run_number: 103, event: 'workflow_dispatch', head_branch: 'develop' },
        { id: 32, run_number: 102, event: 'pull_request', head_branch: 'feature/x' },
        { id: 31, run_number: 101, event: 'push', head_branch: 'develop' },
        {
          ...{ id: 30, run_number: 100, event: 'pull_request', head_branch: 'feature/x' },
          conclusion: 'cancelled',
        },
      ],
      visits: [{ id: 40, run_number: 7 }],
      reports: [32, 33, 34, 40],
    });
    const { history, checkedAt } = await backend.list();
    expect(checkedAt).toBe('2026-12-20T12:00:00.000Z');
    expect(history).toHaveLength(savedRuns.history.length + 5);
    expect(history.slice(-5).map(({ name, branch }) => `${name}: ${branch}`)).toEqual([
      'Run 100: feature/x',
      'Run 101: develop',
      'Run 102: feature/x',
      'Run 103: develop',
      // GitHub lists it under the workflow's branch; its report says what it tested.
      'Visitor run 7: main',
    ]);

    // One was canceled, and one ran no tests.
    const none = { passed: 0, failed: 0, skipped: 0, detailed: false };
    expect(history.at(-5)).toMatchObject({ ...none, conclusion: 'cancelled', commit: 'c30' });
    expect(history.at(-4)).toMatchObject({ ...none, conclusion: 'success' });
    expect(history.some(({ unread }) => unread)).toBe(false);

    const asked = calls.length;
    await backend.list();
    expect(calls).toHaveLength(asked);
    expect(await backend.progress('32')).toMatchObject({
      status: 'done',
      run: { name: 'Run 102', report: { commit: 'c32' } },
    });
    expect(await backend.progress('31')).toBeNull();
    expect(await backend.progress('34')).toBeNull();
  });

  it('lists every run when there are more than GitHub puts on one page', async () => {
    const ci = Array.from({ length: 230 }, (_, index) => ({
      ...{ id: index + 1, run_number: index + 1, event: 'push', head_branch: 'develop' },
      conclusion: 'cancelled',
    }));
    const { backend } = setUp({ ci });
    expect((await backend.list()).history).toHaveLength(savedRuns.history.length + 230);
  });

  it('reads each listed report from GitHub once, however often its page is opened', async () => {
    const ids = Array.from({ length: 40 }, (_, index) => 101 + index);
    const ci = ids.map((id) => ({
      ...{ id, run_number: id, event: 'push', head_branch: 'develop' },
    }));
    const { backend, calls } = setUp({ ci, reports: ids, stored: true });
    await backend.list();
    const asked = calls.length;
    for (let round = 0; round < 3; round += 1) {
      for (const id of ids) {
        expect(await backend.progress(String(id))).toMatchObject({ status: 'done' });
      }
    }
    expect(calls).toHaveLength(asked);
  });

  it("reads old reports from GitHub only so often an hour, but always a visitor's own", async () => {
    const ids = [101, 102, 103];
    const ci = ids.map((id) => ({
      ...{ id, run_number: id, event: 'push', head_branch: 'develop' },
    }));
    const { backend, github } = setUp(
      { ci, reports: [...ids, 900] },
      { limits: { keptReports: 1, reportReadsPerHour: 2 } },
    );
    // The two newest are read and only the last of them stays in memory, so looking for a newer
    // release finds the allowance used up. All three are listed all the same.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { history } = await backend.list();
    expect(history).toHaveLength(savedRuns.history.length + 3);
    expect(history.slice(-3).map(({ unread }) => unread ?? false)).toEqual([true, false, false]);
    expect(logged).toHaveBeenCalled();
    await expect(backend.progress('101')).rejects.toThrow(/allowance/);

    await backend.start(plan);
    github.status = 'completed';
    vi.advanceTimersByTime(5000);
    expect(await backend.progress('900')).toMatchObject({ status: 'done' });

    vi.advanceTimersByTime(60 * 60_000);
    expect(await backend.progress('101')).toMatchObject({ status: 'done' });
  });

  it('offers the tests of the newest full run that is on main', async () => {
    const ci = [35, 34, 33].map((id) => ({
      ...{ id, run_number: id, event: 'workflow_dispatch', head_branch: 'develop' },
    }));
    const visits = [{ id: 40, run_number: 7 }];
    const { backend } = setUp({
      ...{ ci, visits, reports: [33, 34, 35, 40] },
      // 35 is not released yet, and 40 ran only a visitor's picks.
      released: ['c33', 'c34', 'c40'],
    });
    expect((await backend.list()).live).toMatchObject({ id: '34', report: { commit: 'c34' } });
  });

  it('keeps the saved tests when nothing newer is released', async () => {
    const ci = [{ id: 33, run_number: 33, event: 'workflow_dispatch', head_branch: 'develop' }];
    const { backend } = setUp({ ci, reports: [33] });
    expect((await backend.list()).live).toEqual(latest);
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

  it('waits a minute after a run and tests main, on a local server too', () => {
    const env = { TEST_RUNS_TOKEN: 'x', TEST_RUNS_REF: 'feature/x' };
    const local = backendFromEnv({ ...env, NODE_ENV: 'development' });
    expect(local).toMatchObject({ mode: 'github', branch: 'main', waitSeconds: 60 });
    const live = backendFromEnv({ TEST_RUNS_TOKEN: 'x', NODE_ENV: 'production' });
    expect(live).toMatchObject({ branch: 'main', waitSeconds: 60 });
  });

  it('starts nothing when off, but still shows the saved runs and their code', async () => {
    const off = backendFromEnv({ NODE_ENV: 'production' });
    await expect(off.start(plan)).rejects.toThrow('TEST_RUNS_TOKEN');
    expect(await off.list()).toEqual(savedRuns);
    expect(await off.progress(latest.id)).toMatchObject({ status: 'done', run: latest });
    expect(await off.progress('nope')).toBeNull();
  });
});
