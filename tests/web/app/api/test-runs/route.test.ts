// @vitest-environment node
/**
 * Unit tests for `GET` and `POST /api/test-runs`, and `GET /api/test-runs/[id]`: the request checks, the
 * wait between one visitor's runs, and each answer.
 *
 * @packageDocumentation
 */

import { testRunsBackend, type StartResult } from '@/lib/test-runs/backend';
import { savedRuns } from '@/lib/test-runs/saved';
import { starterSelection } from '@/lib/test-runs/selection';
import { simulatedStepMs } from '@/lib/test-runs/simulated';
import { GET } from '@/app/api/test-runs/[id]/route';
import { GET as LIST, POST } from '@/app/api/test-runs/route';

const site = 'http://localhost:3000';
const latest = savedRuns.live;
const picked = { tests: [...starterSelection(latest).testIds], projects: ['chromium'] };

let visitors = 0;
/** A new visitor's address, so one test's runs never make another test wait. */
const newVisitor = () => `203.0.113.${(visitors += 1)}`;

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request(`${site}/api/test-runs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'localhost:3000',
        origin: site,
        'cf-connecting-ip': newVisitor(),
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

const get = (id: string) =>
  GET(new Request(`${site}/api/test-runs/${id}`), { params: Promise.resolve({ id }) });

describe('GET /api/test-runs', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the runs without their results', async () => {
    const response = await LIST();
    expect(response.status).toBe(200);
    const { history, checkedAt } = savedRuns;
    expect(await response.json()).toEqual({ history, checkedAt });
  });

  it('keeps the reason to itself when there is no list', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(testRunsBackend(), 'list').mockRejectedValueOnce(new Error('Bad credentials'));
    const response = await LIST();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'error' });
    expect(logged).toHaveBeenCalled();
  });
});

describe('POST /api/test-runs', () => {
  const start = () => vi.spyOn(testRunsBackend(), 'start');

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts the picked tests', async () => {
    const started = start();
    const response = await post(picked);
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ status: 'started' });
    expect(started.mock.lastCall?.[0]).toMatchObject({
      projects: ['chromium'],
      count: picked.tests.length,
    });
  });

  it('refuses other sites, other types, big bodies and bad picks, and starts nothing', async () => {
    const started = start();
    const refused = [
      [await post(picked, { origin: 'https://evil.example' }), 403],
      [await post(picked, { 'content-type': 'text/plain' }), 415],
      [await post({ ...picked, note: 'x'.repeat(20_000) }), 413],
      [await post([]), 400],
      [await post({ tests: 'all', projects: [] }), 422],
      [await post({ tests: ['site/photo.spec.ts; rm -rf /'], projects: ['chromium'] }), 422],
      [await post({ tests: picked.tests, projects: ['--config=evil'] }), 422],
    ] as const;
    for (const [response, status] of refused) expect(response.status).toBe(status);
    expect(started).not.toHaveBeenCalled();
  });

  it('makes one visitor wait from when their run ends, but not another', async () => {
    vi.useFakeTimers();
    const headers = { 'cf-connecting-ip': newVisitor() };
    const again = async () => {
      const response = await post(picked, headers);
      return [response.status, await response.json()];
    };
    const first = await post(picked, headers);
    expect(first.status).toBe(202);
    const { id } = (await first.json()) as { id: string };
    expect(await again()).toEqual([409, { status: 'running', id }]);
    expect((await post(picked)).status).toBe(202);

    // The run takes four seconds, and the simulated wait is ten.
    vi.advanceTimersByTime(4 * simulatedStepMs + 3000);
    expect(await again()).toEqual([429, { status: 'wait', waitSeconds: 7 }]);
    vi.advanceTimersByTime(7000);
    expect((await again())[0]).toBe(202);
  });

  it.each([
    ['busy', 409],
    ['daily-limit', 429],
  ] as const)('answers %s with %i, and the visitor can try again at once', async (status, code) => {
    const started = start().mockResolvedValueOnce({ status } as StartResult);
    const headers = { 'cf-connecting-ip': newVisitor() };
    const response = await post(picked, headers);
    expect(response.status).toBe(code);
    expect(await response.json()).toEqual({ status });
    expect((await post(picked, headers)).status).toBe(202);
    expect(started).toHaveBeenCalledTimes(2);
  });

  it("passes on which visitor's run is going", async () => {
    const busy: StartResult = { status: 'busy', id: '900', url: 'https://github.com/x' };
    start().mockResolvedValueOnce(busy);
    const response = await post(picked);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(busy);
  });

  it('keeps the reason to itself when GitHub refuses', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    start().mockRejectedValueOnce(new Error('Bad credentials'));
    const response = await post(picked);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'error' });
    expect(logged).toHaveBeenCalled();
  });
});

describe('GET /api/test-runs/[id]', () => {
  it('answers with a listed run and its code', async () => {
    const response = await get(latest.id);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ status: 'done', run: { name: latest.name } });
  });

  it('knows no other runs', async () => {
    expect((await get('1')).status).toBe(404);
  });
});
