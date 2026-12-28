/**
 * Unit tests for the `/tests` page's demo runner and run browser working together.
 *
 * @packageDocumentation
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  mockAllIsIntersecting,
  resetIntersectionMocking,
  setupIntersectionMocking,
} from 'react-intersection-observer/test-utils';
import { SWRConfig } from 'swr';
import {
  hasResults,
  isListed,
  withoutCode,
  type FullRun,
  type HistoryEntry,
  type RunnerMode,
  type RunProgress,
  type TestRun,
} from '@/lib/test-runs/model';
import { savedLive, savedRun, savedRuns } from '@/lib/test-runs/saved';
import { planRun, starterSelection } from '@/lib/test-runs/selection';
import { simulatedBackend, simulatedStepMs } from '@/lib/test-runs/simulated';
import { callTest, runWithCalls, unitTest } from '@portfolio/web-tests/fixtures/telephony-run';
import { TestLab } from '@/components/features/test-lab/TestLab';

const live = withoutCode(savedLive);
const { count } = planRun(live, starterSelection(live));
/** The runs to browse. */
const tested = savedRuns.history.filter(hasResults);
/** Long enough for a simulated run to end and the page to notice. */
const runTime = simulatedStepMs * 4 + 1000;

/** The page's parts with the saved runs, unless told otherwise, and an empty request cache. */
function Lab({
  newest = savedLive,
  mode = 'simulated',
  history = savedRuns.history,
  runs = live,
}: {
  newest?: FullRun;
  mode?: RunnerMode;
  history?: HistoryEntry[];
  runs?: TestRun;
}) {
  // As if the server had answered: the list, and the newest run's results.
  const opened = history.findLast(({ detailed }) => detailed)?.id ?? '';
  const fallback = {
    '/api/test-runs': { history, checkedAt: savedRuns.checkedAt },
    [`/api/test-runs/${opened}`]: { status: 'done', steps: [], run: { ...newest, id: opened } },
  };
  return (
    <SWRConfig value={{ provider: () => new Map(), fallback }}>
      <TestLab live={runs} runner={{ mode, branch: 'main', waitSeconds: 10 }} />
    </SWRConfig>
  );
}

// Radix measures its controls; jsdom has no layout to measure.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('TestLab', () => {
  /** Records each element the page scrolls to. */
  const scrolled = vi.fn(function (this: Element) {
    return this;
  });
  let answers: ((path: string, init?: RequestInit) => Promise<Response> | undefined)[];

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NoopResizeObserver);
    // Nor can it capture the pointer, which Radix asks about when a menu opens.
    Element.prototype.hasPointerCapture = () => false;
    setupIntersectionMocking(vi.fn);
    // jsdom has no layout, so it has no scrollIntoView either.
    Element.prototype.scrollIntoView = scrolled;
    scrolled.mockClear();
    vi.useFakeTimers();
    answers = [];
    const backend = simulatedBackend();
    vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
      for (const answer of answers) {
        const response = answer(path, init);
        if (response) return response;
      }
      if (init?.method !== 'POST') {
        return Response.json(await backend.progress(path.split('/').at(-1) ?? ''));
      }
      const { tests, projects } = JSON.parse(String(init.body)) as Record<string, string[]>;
      const plan = planRun(live, { testIds: new Set(tests), projects: new Set(projects) });
      return Response.json(await backend.start(plan), { status: 202 });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetIntersectionMocking();
  });

  /** The runner's status line, the first live region on the page. */
  const status = () =>
    within(screen.getByRole('region', { name: 'Run the tests' })).getByRole('status');

  const runButton = () => screen.getByRole('button', { name: `Run ${count} tests` });

  const showAll = () => fireEvent.click(screen.getByRole('button', { name: /^Show all/ }));

  const runCards = () =>
    within(screen.getByRole('radiogroup', { name: /^Run/ })).getAllByRole('radio');

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('says a local server simulates, and starts with a few tests picked', () => {
    render(<Lab />);
    expect(screen.getByText('Simulated')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Not started.');
    expect(screen.getByRole('button', { name: `Tests ${count} tests` })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Browsers Chromium' })).toBeEnabled();
  });

  it('says a real server starts a real job, and one without a token starts nothing', () => {
    const { unmount } = render(<Lab mode="github" />);
    expect(screen.getByText(/starts a real GitHub Actions job/)).toBeInTheDocument();
    expect(screen.queryByText('Simulated')).toBeNull();
    expect(runButton()).toBeEnabled();
    unmount();

    render(<Lab mode="off" />);
    expect(screen.getByText(/^Starting runs is switched off/)).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it('follows a run, then shows it as the picked run in the browser', async () => {
    render(<Lab />);
    fireEvent.click(runButton());
    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Tests/ })).toBeDisabled();

    await wait(100);
    expect(status()).toHaveTextContent('Install packages.');
    await wait(simulatedStepMs + 500);
    expect(status()).toHaveTextContent('Build the site.');
    expect(screen.getByText('Progress: 1 of 4 steps')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Your run 1/ })).toBeNull();

    await wait(runTime);
    expect(status()).toHaveTextContent(`Done: ${count} passed, 0 failed, 0 skipped.`);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getAllByRole('radio', { name: /Your run 1/ })).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
    expect(screen.getByText(`${count} tests match.`)).toBeInTheDocument();
  });

  it('shows a telephony test without browsers, and its SIP log below its code', async () => {
    answers.push((path) =>
      path.endsWith(runWithCalls.id)
        ? Promise.resolve(Response.json({ status: 'done', steps: [], run: runWithCalls }))
        : undefined,
    );
    // The code's part of the page loads on demand, for real.
    vi.useRealTimers();
    render(<Lab newest={runWithCalls} />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tests' }), {
      target: { value: 'test_ivr.py' },
    });
    const tests = within(screen.getByRole('list', { name: 'Tests' }));
    const open = (title: string) =>
      fireEvent.click(tests.getByRole('button', { name: new RegExp(title) }));
    expect(tests.queryByText(/IVR$/)).toBeNull();

    open(callTest.title);
    const code = await tests.findByRole('region', { name: `Code of ${callTest.title}` });
    const log = tests.getByRole('region', { name: `Log of ${callTest.title}` });
    expect(code).toHaveTextContent('def test_pressing_1');
    expect(log).toHaveTextContent('INVITE sip:ivr@[IPv4] SIP/2.0');
    expect(code.compareDocumentPosition(log)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(tests.getByText('Passed in 3.2 s')).toBeInTheDocument();
    expect(tests.queryByRole('table')).toBeNull();

    open(unitTest.title);
    expect(await tests.findByRole('region', { name: `Code of ${unitTest.title}` })).toBeVisible();
    expect(tests.getAllByRole('region', { name: /^Log of/ })).toHaveLength(1);
  });

  it('picks every IVR test with one checkbox', () => {
    render(<Lab runs={withoutCode(runWithCalls)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Tests/ }));
    const ivr = screen.getByRole('checkbox', { name: 'IVR tests (2)' });
    expect(ivr).not.toBeChecked();
    fireEvent.click(ivr);
    expect(ivr).toBeChecked();
    expect(screen.getByText(`Run ${count + 2} tests`)).toBeInTheDocument();
  });

  it('waits before the next run, and keeps both runs', async () => {
    render(<Lab />);
    fireEvent.click(runButton());
    await wait(runTime);
    expect(runButton()).toBeDisabled();
    expect(screen.getByText(/^Next run in/)).toBeInTheDocument();

    await wait(10_000);
    expect(runButton()).toBeEnabled();
    fireEvent.click(runButton());
    await wait(runTime);
    expect(screen.getByRole('radio', { name: /Your run 2/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Your run 1/ })).not.toBeChecked();

    expect(runCards()).toHaveLength(3);
    expect(runCards()[0]).toHaveAccessibleName(/^Your run 2/);
  });

  it('can start a run while the history and results load, each grayed out under a ring', async () => {
    let answerList = (_response: Response) => {};
    answers.push((path, init) =>
      path === '/api/test-runs' && init?.method !== 'POST'
        ? new Promise((resolve) => (answerList = resolve))
        : undefined,
    );
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TestLab live={live} runner={{ mode: 'simulated', branch: 'main', waitSeconds: 10 }} />
      </SWRConfig>,
    );
    await wait(100);
    expect(runButton()).toBeEnabled();
    for (const [name, label] of [
      ['Run history', 'Loading the run history…'],
      ['Browse a CI run', 'Loading the runs…'],
    ] as const) {
      const section = screen.getByRole('region', { name });
      expect(within(section).getByRole('status')).toHaveTextContent(label);
      expect(section.querySelector('[aria-busy=true] > [inert]')).not.toBeNull();
    }

    const { history, checkedAt } = savedRuns;
    await act(async () => answerList(Response.json({ history, checkedAt })));
    await wait(100);
    expect(screen.queryByText('Loading the run history…')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show as a table' })).toBeEnabled();
    expect(runCards()[0]).toBeChecked();
    expect(screen.getByRole('table', { name: 'Results by browser project' })).toBeVisible();
  });

  it('shows a run that ends before the others have loaded, and keeps it once they have', async () => {
    let answerList = (_response: Response) => {};
    answers.push((path, init) =>
      path === '/api/test-runs' && init?.method !== 'POST'
        ? new Promise((resolve) => (answerList = resolve))
        : undefined,
    );
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TestLab live={live} runner={{ mode: 'simulated', branch: 'main', waitSeconds: 10 }} />
      </SWRConfig>,
    );
    fireEvent.click(runButton());
    await wait(runTime);
    expect(screen.getByRole('table', { name: 'Results by browser project' })).toBeVisible();

    const { history, checkedAt } = savedRuns;
    await act(async () => answerList(Response.json({ history, checkedAt })));
    await wait(100);
    expect(screen.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
  });

  it('says so when the runs do not load, and tries again', async () => {
    let status = 503;
    const { history, checkedAt } = savedRuns;
    answers.push((path, init) =>
      path === '/api/test-runs' && init?.method !== 'POST'
        ? Promise.resolve(Response.json({ history, checkedAt }, { status }))
        : undefined,
    );
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <TestLab live={live} runner={{ mode: 'simulated', branch: 'main', waitSeconds: 10 }} />
      </SWRConfig>,
    );
    await wait(100);
    expect(screen.getByText('The run history did not load. Trying again.')).toBeVisible();
    expect(screen.getByText('The runs did not load. Trying again.')).toBeVisible();

    status = 200;
    await wait(20_000);
    expect(screen.getByRole('button', { name: 'Show as a table' })).toBeEnabled();
  });

  it('leaves canceled runs and runs without tests out of the history, unless they failed', () => {
    const entry = (id: string, conclusion: string): HistoryEntry => ({
      ...{ id, name: `Run ${id}`, branch: 'develop', commit: 'abc1234', conclusion },
      ...{ startedAt: '2027-01-01T00:00:00.000Z', durationMs: 0, detailed: false },
      ...{ passed: 0, failed: 0, skipped: 0 },
    });
    const history = [
      ...tested,
      ...[entry('901', 'cancelled'), { ...entry('902', 'cancelled'), passed: 3 }],
      ...[entry('903', 'success'), entry('904', 'failure')],
      { ...entry('905', ''), unread: true },
    ];
    render(<Lab history={history} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const rows = within(screen.getByRole('table', { name: 'Run history' })).getAllByRole('row');
    expect(rows).toHaveLength(tested.length + 3);
    expect(screen.getByRole('row', { name: /^Run 904 .*Failed.*None/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /^Run 905 .*Not loaded yet/ })).toBeVisible();
    showAll();
    expect(runCards()).toHaveLength(tested.length);
  });

  it('sorts the history table by date first, then by the column picked, runs by number', () => {
    render(<Lab />);
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = within(screen.getByRole('table', { name: 'Run history' }));
    const names = () => table.getAllByRole('rowheader').map((cell) => cell.textContent);
    const dates = () => table.getAllByRole('time').map((cell) => cell.getAttribute('dateTime')!);
    const heading = (name: string) => table.getByRole('columnheader', { name });

    expect(heading('Date')).toHaveAttribute('aria-sort', 'descending');
    expect(dates()).toEqual(dates().toSorted().toReversed());
    fireEvent.click(within(heading('Date')).getByRole('button'));
    expect(heading('Date')).toHaveAttribute('aria-sort', 'ascending');
    expect(dates()).toEqual(dates().toSorted());

    fireEvent.click(within(heading('Run')).getByRole('button'));
    expect(heading('Date')).toHaveAttribute('aria-sort', 'none');
    const byNumber = new Intl.Collator('en', { numeric: true });
    expect(names()).toEqual(names().toSorted(byNumber.compare));
  });

  it('shows the three newest runs, then all of them, and back', () => {
    render(<Lab />);
    expect(runCards()).toHaveLength(3);
    const total = tested.length;
    const more = screen.getByRole('button', { name: `Show all ${total}` });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(runCards()).toHaveLength(total);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer', expanded: true }));
    expect(runCards()).toHaveLength(3);
  });

  it('lists every run on every branch, newest first, and narrows them to one branch', () => {
    render(<Lab />);
    showAll();
    expect(runCards()).toHaveLength(tested.length);
    expect(runCards()[0]).toHaveAccessibleName(new RegExp(`^${tested.at(-1)!.name}(?!\\d)`));
    expect(
      screen.getByRole('radio', { name: /^Run 81.*update\/voxeo-integrations/ }),
    ).toBeEnabled();

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Branch' }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('option', { name: 'develop' }), { key: 'Enter' });
    const onDevelop = tested.filter(({ branch }) => branch === 'develop');
    expect(runCards()).toHaveLength(onDevelop.length);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(runCards()).toHaveLength(3);
    for (const card of runCards()) expect(card).toHaveAccessibleName(/develop at/);
  });

  it('loads the results of an older run when it is picked', async () => {
    const older = savedRuns.history.find(({ name }) => name === 'Run 16')!;
    render(<Lab />);
    showAll();
    fireEvent.click(screen.getByRole('radio', { name: /^Run 16(?!\d)/ }));
    expect(screen.getByText('Loading the results…')).toBeInTheDocument();
    await wait(100);
    const { tests } = savedRun(older.id)!.report;
    expect(screen.getByText(`${tests.length} tests match.`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Run 16 on GitHub/ })).toHaveAttribute(
      'href',
      older.url,
    );
  });

  it('says so when a run kept only its totals, or its results do not load', async () => {
    answers.push((path) =>
      path.endsWith(tested.find(({ name }) => name === 'Run 16')!.id)
        ? Promise.resolve(Response.json({ status: 'error' }, { status: 503 }))
        : undefined,
    );
    render(<Lab />);
    showAll();
    fireEvent.click(screen.getByRole('radio', { name: /^Run 81/ }));
    expect(screen.getByText(/^This run kept only its totals/)).toBeInTheDocument();
    expect(screen.getByText(/^21 passed, 0 failed, 0 skipped/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /^Run 16(?!\d)/ }));
    await wait(100);
    expect(screen.getByText(/^The results of each test did not load/)).toBeInTheDocument();
  });

  it.each([
    ['daily-limit', 429, /^Visitors have used up today’s runs/],
    ['wait', 429, /^Your last run ended a moment ago/],
    ['error', 503, /^The run did not start/],
  ])('explains a refusal: %s', async (reason, code, text) => {
    answers.push((_path, init) =>
      init?.method === 'POST'
        ? Promise.resolve(Response.json({ status: reason }, { status: code }))
        : undefined,
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(status()).toHaveTextContent(text);
    expect(runButton()).toBeEnabled();
  });

  const busyText = 'Another test is already in progress. Please try again later.';

  it("warns that another visitor's test is going, and shows that one's progress", async () => {
    const url = 'https://github.com/ricalver/portfolio/actions/runs/900';
    let progress: RunProgress = {
      status: 'running',
      steps: [
        { name: 'Build the site', state: 'passed' },
        { name: 'Run the tests', state: 'running' },
      ],
    };
    answers.push((_path, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? Response.json({ status: 'busy', id: '900', url }, { status: 409 })
          : Response.json(progress),
      ),
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(screen.getByRole('alert')).toHaveTextContent(busyText);
    expect(
      screen.getByRole('progressbar', { name: 'Progress of the other test: 1 of 2 steps' }),
    ).toBeInTheDocument();
    expect(status()).toHaveTextContent('Run the tests.');
    expect(screen.getByRole('link', { name: /^See it on GitHub/ })).toHaveAttribute('href', url);
    expect(runButton()).toBeDisabled();

    // Its results are the other visitor's: none are added here, and this one need not wait.
    progress = { status: 'done', steps: [], endedAt: new Date().toISOString(), run: savedLive };
    await wait(5000);
    expect(status()).toHaveTextContent(/^The other test is done: \d+ passed/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('radio', { name: /Your run/ })).toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
    expect(runButton()).toBeEnabled();
  });

  it("picks up the visitor's own run when another tab started it", async () => {
    answers.push((_path, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? Response.json({ status: 'running', id: '900' }, { status: 409 })
          : Response.json({ status: 'done', steps: [], run: savedLive }),
      ),
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(screen.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
  });

  it('warns, and lets the visitor ask again, when the run going is not known', async () => {
    answers.push((_path, init) =>
      init?.method === 'POST'
        ? Promise.resolve(Response.json({ status: 'busy' }, { status: 409 }))
        : undefined,
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(screen.getByRole('alert')).toHaveTextContent(busyText);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(runButton()).toBeEnabled();
  });

  it('links to the job on GitHub, also when it ends without results', async () => {
    const url = 'https://github.com/ricalver/portfolio/actions/runs/900';
    const progress: RunProgress = { status: 'failed', steps: [] };
    answers.push((_path, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? Response.json({ status: 'started', id: '900', url }, { status: 202 })
          : Response.json(progress),
      ),
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(status()).toHaveTextContent('The run ended without results.');
    expect(screen.getByRole('link', { name: /^See it on GitHub/ })).toHaveAttribute('href', url);
    expect(screen.getByRole('link', { name: /^See it on GitHub/ })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(runButton()).toBeDisabled();
    await wait(10_000);
    expect(runButton()).toBeEnabled();
  });

  it('shows the GitHub link under the steps, once there are steps', async () => {
    const url = 'https://github.com/ricalver/portfolio/actions/runs/900';
    let progress: RunProgress = { status: 'queued', steps: [] };
    answers.push((_path, init) =>
      Promise.resolve(
        init?.method === 'POST'
          ? Response.json({ status: 'started', id: '900', url }, { status: 202 })
          : Response.json(progress),
      ),
    );
    render(<Lab mode="github" />);
    fireEvent.click(runButton());
    await wait(100);
    expect(status()).toHaveTextContent('Waiting for a GitHub Actions runner.');
    expect(screen.queryByRole('link', { name: /^See it on GitHub/ })).toBeNull();

    progress = { status: 'running', steps: [{ name: 'Build the site', state: 'running' }] };
    await wait(5000);
    const link = screen.getByRole('link', { name: /^See it on GitHub/ });
    const steps = screen.getByRole('list', { name: 'Job steps' });
    expect(steps.compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('scrolls to the report when a run completes, and not before', async () => {
    render(<Lab />);
    fireEvent.click(runButton());
    await wait(simulatedStepMs);
    expect(scrolled).not.toHaveBeenCalled();
    await wait(runTime);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.results[0]?.value).toBe(
      screen.getByRole('heading', { name: 'Browse a CI run' }),
    );
  });

  it('labels a run that failed outside its tests as failed', () => {
    const listed = savedRuns.history.filter(isListed);
    const newest = { ...listed.at(-1)!, passed: 600, failed: 0, conclusion: 'failure' };
    const history = [...listed.slice(0, -1), newest];
    render(<Lab history={history} />);
    expect(within(runCards()[0]!.closest('label')!).getByText('Failed')).toBeVisible();
  });

  it('shows the run history as a table', () => {
    render(<Lab />);
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Run history' });
    expect(within(table).getAllByRole('row')).toHaveLength(
      savedRuns.history.filter(isListed).length + 1,
    );
    expect(
      within(table).getByRole('row', { name: /Run 63 .*develop .* 600 0 8 7 min 7 s$/ }),
    ).toBeVisible();
    expect(within(table).getByRole('link', { name: /^Run 63/ })).toHaveAttribute(
      'href',
      'https://github.com/ricalver/portfolio/actions/runs/50167739323',
    );
  });

  it('adds a finished run to the history', async () => {
    render(<Lab />);
    fireEvent.click(runButton());
    await wait(runTime);
    fireEvent.click(screen.getByRole('button', { name: 'Show as a table' }));
    const table = screen.getByRole('table', { name: 'Run history' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(
      new RegExp(`^Your run 1main.*UTCPassed${count}00`),
    );
  });

  it('collapses and reopens a branch of the found tests, and forgets that after the search', () => {
    render(<Lab />);
    fireEvent.click(screen.getByRole('button', { name: /^Tests/ }));
    const menu = within(screen.getByRole('dialog', { name: 'Pick tests' }));
    const search = (words: string) =>
      fireEvent.change(menu.getByRole('searchbox', { name: 'Find tests' }), {
        target: { value: words },
      });
    const arrow = (name: string) => menu.getByRole('button', { name: `Contents of ${name}` });
    const spec = 'share.spec.ts';
    expect(arrow(spec)).toHaveAttribute('aria-expanded', 'false');

    // The folder, the file and its three tests.
    search('share.spec');
    expect(menu.getAllByRole('checkbox')).toHaveLength(5);
    fireEvent.click(arrow(spec));
    expect(arrow(spec)).toHaveAttribute('aria-expanded', 'false');
    expect(menu.getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.click(arrow(spec));
    expect(menu.getAllByRole('checkbox')).toHaveLength(5);
    fireEvent.click(arrow('site'));
    expect(menu.getAllByRole('checkbox')).toHaveLength(1);

    // Other words open everything they find again.
    search('share');
    expect(arrow('site')).toHaveAttribute('aria-expanded', 'true');
    expect(arrow(spec)).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(arrow('site'));

    // The tree is as it was before the search.
    search('');
    expect(arrow('site')).toHaveAttribute('aria-expanded', 'true');
    expect(arrow(spec)).toHaveAttribute('aria-expanded', 'false');
  });

  it('lists the tests that were skipped in any browser', () => {
    render(<Lab />);
    fireEvent.click(screen.getByRole('radio', { name: 'Skipped' }));
    expect(screen.getByText('3 tests match, with 8 skipped results.')).toBeInTheDocument();
    const list = within(screen.getByRole('list', { name: 'Tests' }));
    for (const row of list.getAllByRole('listitem')) expect(row).toHaveTextContent('Skipped');
  });

  it('fills the first page as the visitor scrolls, and starts there again after a filter', () => {
    render(<Lab />);
    const total = live.report.tests.length;
    const rows = () =>
      within(screen.getByRole('list', { name: 'Tests' })).getAllByRole('listitem').length;
    const pages = within(screen.getByRole('navigation', { name: 'Pages of tests' }));
    expect(rows()).toBe(25);
    // The marker is in view for good, so the page loads to its end, and no further.
    mockAllIsIntersecting(true);
    expect(rows()).toBe(50);
    expect(screen.queryByText('Loading more tests…')).toBeNull();
    // jsdom has no animations, so no slide here.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    fireEvent.click(pages.getByRole('button', { name: 'Last page' }));
    expect(pages.getByText(new RegExp(`–${total} of ${total}$`))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Passed' }));
    expect(
      within(screen.getByRole('navigation', { name: 'Pages of tests' })).getByText(/^1–50 of/),
    ).toBeInTheDocument();
  });

  it('lists a failed test first, closed, with one reason below its code', async () => {
    const broken = savedLive.report.tests.findLast(({ projects }) => projects.includes('webkit'))!;
    const failing: FullRun = structuredClone(savedLive);
    for (const project of ['webkit', 'mobile-safari']) {
      failing.report.results[broken.id]![project] = ['failed', 5, `Error: boom in ${project}`];
    }
    answers = [() => Promise.resolve(Response.json({ status: 'done', steps: [], run: failing }))];
    render(<Lab newest={failing} />);
    expect(screen.getByText('2 failed')).toBeInTheDocument();
    const first = within(screen.getByRole('list', { name: 'Tests' })).getAllByRole('listitem')[0]!;
    expect(first).toHaveTextContent(broken.title);
    const row = within(first);
    expect(row.queryByText(/^Error: boom/)).toBeNull();

    fireEvent.click(row.getByRole('button'));
    await wait(100);
    const code = row.getByRole('region', { name: `Code of ${broken.title}` });
    const reason = row.getByRole('heading', { name: 'Why it failed on phone and desktop' });
    expect(row.getAllByText(/^Error: boom/)).toHaveLength(1);
    expect(code.compareDocumentPosition(reason)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('picks tests from a tree of folders and files', () => {
    render(<Lab />);
    fireEvent.click(screen.getByRole('button', { name: /^Tests/ }));
    const menu = within(screen.getByRole('dialog', { name: 'Pick tests' }));

    expect(menu.getByRole('checkbox', { name: /^photo\.spec\.ts/ })).toBeChecked();
    expect(menu.getByRole('checkbox', { name: /^site/ })).toHaveAttribute('aria-checked', 'mixed');
    expect(menu.queryByRole('checkbox', { name: /favicon/ })).toBeNull();

    fireEvent.click(menu.getByRole('checkbox', { name: /^site/ }));
    expect(menu.getByRole('checkbox', { name: /^header\.spec\.ts/ })).toBeChecked();
    fireEvent.click(menu.getByRole('checkbox', { name: /^site/ }));
    expect(menu.getByRole('checkbox', { name: /^site/ })).not.toBeChecked();

    fireEvent.click(menu.getByRole('button', { name: 'Contents of assets.spec.ts' }));
    fireEvent.click(menu.getByRole('checkbox', { name: 'refuses local files' }));
    expect(menu.getByRole('checkbox', { name: /^assets\.spec\.ts/ })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
  });

  it('searches for words typed before the page was interactive', () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Lab />);
    document.body.append(container);
    within(container).getByRole<HTMLInputElement>('searchbox').value = 'Copy link puts';

    render(<Lab />, { container, hydrate: true });
    expect(screen.getByRole('searchbox')).toHaveValue('Copy link puts');
    expect(screen.getByText('1 test matches.')).toBeInTheDocument();
  });
});
