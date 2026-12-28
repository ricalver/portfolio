/**
 * `GET /api/test-runs` lists the runs on `/tests`, and `POST` starts one of the tests a visitor
 * picked there.
 *
 * @packageDocumentation
 */

import { LRUCache } from 'lru-cache';
import { z } from '@/lib/zod';
import {
  declaredWithin,
  isJson,
  parseJsonObject,
  readLimited,
  reply,
  sameSite,
  visitorOf,
} from '@/lib/http';
import { testRunsBackend } from '@/lib/test-runs/backend';
import { planRun } from '@/lib/test-runs/selection';
import { errorText } from '@/lib/error-text';

/** The largest request body accepted, in bytes. Every test and browser is about 3 KB. */
const maxBodyBytes = 16 * 1024;

const bodySchema = z.object({
  tests: z.array(z.string().max(40)).max(1000),
  projects: z.array(z.string().max(40)).max(20),
});

/**
 * Each visitor's last run, by `visitorOf`. Forgotten after twenty minutes: a run's job stops after
 * fifteen, and the wait is a minute.
 */
const lastRuns = new LRUCache<string, string>({
  max: 1000,
  ttl: 20 * 60_000,
  ttlAutopurge: true,
});

/**
 * Lists every run, without their results.
 *
 * @returns 200 with the `history` and when GitHub was asked for it, or 503 when that failed.
 */
export async function GET(): Promise<Response> {
  try {
    const { history, checkedAt } = await testRunsBackend().list();
    return reply(200, { history, checkedAt });
  } catch (error) {
    console.error('Could not list test runs:', errorText(error));
    return reply(503, { status: 'error' });
  }
}

/**
 * Starts a run. The browser sends ids only; what runs is looked up in the newest full run of `main`, so
 * a visitor can never send text of their own to GitHub.
 *
 * @param request - JSON with `tests` (ids) and `projects` (browser names).
 * @returns 202 with the run's id; 409 while this visitor's or another's run is going, with that
 * run's id when it is known; 429 with the
 * seconds to wait, or when the day's runs are used up; 503 when runs are off or GitHub refuses; or 400,
 * 403, 413, 415 or 422 for a bad request.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return reply(403, { status: 'forbidden' });
  if (!isJson(request)) return reply(415, { status: 'unsupported' });
  if (!declaredWithin(request, maxBodyBytes)) return reply(413, { status: 'too-large' });
  const text = await readLimited(request, maxBodyBytes);
  if (text === null) return reply(413, { status: 'too-large' });
  const body = parseJsonObject(text);
  if (!body.ok) return reply(400, { status: 'bad-request', reason: body.reason });
  const picked = bodySchema.safeParse(body.value);
  if (!picked.success) return reply(422, { status: 'invalid' });

  const backend = testRunsBackend();
  if (backend.mode === 'off') return reply(503, { status: 'off' });
  const { live } = await backend.list();
  const selection = {
    testIds: new Set(picked.data.tests),
    projects: new Set(picked.data.projects),
  };
  const plan = planRun(live, selection);
  if (!plan.count) return reply(422, { status: 'invalid' });

  const visitor = visitorOf(request);
  try {
    const lastRun = lastRuns.get(visitor);
    const last = lastRun ? await backend.progress(lastRun) : null;
    if (last && !last.endedAt) return reply(409, { status: 'running', id: lastRun });
    if (last?.endedAt) {
      const readyAt = Date.parse(last.endedAt) + backend.waitSeconds * 1000;
      const waitSeconds = Math.ceil((readyAt - Date.now()) / 1000);
      if (waitSeconds > 0) return reply(429, { status: 'wait', waitSeconds });
    }
    const result = await backend.start(plan);
    if (result.status === 'started') {
      lastRuns.set(visitor, result.id);
      return reply(202, result);
    }
    return reply(result.status === 'busy' ? 409 : 429, result);
  } catch (error) {
    console.error('Could not start a test run:', errorText(error));
    return reply(503, { status: 'error' });
  }
}
