/**
 * `POST /api/test-runs` and `GET /api/test-runs/[id]` called directly, with no browser: the
 * server must apply every rule itself. The suite's server simulates runs, so nothing here
 * starts a GitHub job.
 *
 * Variations: they run once, in the `api` project, since no browser is involved.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

test.describe('test runs endpoint', () => {
  /**
   * Steps:
   * 1. POST a test id the suite does not have, then Playwright options as project names.
   * 2. Check each answers 422, so nothing a visitor types can reach the job.
   */
  test('refuses tests and browsers it does not know', async ({ request }) => {
    for (const data of [
      { tests: ['$(id)'], projects: ['chromium'] },
      { tests: ['0123456789ab'], projects: ['--config=/tmp/evil'] },
      { tests: 'all', projects: 'all' },
    ]) {
      const response = await request.post('/api/test-runs', { data });
      expect(response.status(), JSON.stringify(data)).toBe(422);
    }
  });

  /**
   * Steps:
   * 1. POST with an Origin header of another site, then form-encoded, then 20 KB.
   * 2. Check 403, 415 and 413.
   */
  test('refuses other sites, non-JSON bodies and big bodies', async ({ request }) => {
    const data = { tests: [], projects: [] };
    const crossSite = await request.post('/api/test-runs', {
      data,
      headers: { origin: 'https://evil.example' },
    });
    expect(crossSite.status()).toBe(403);
    const form = await request.post('/api/test-runs', { form: { tests: 'x' } });
    expect(form.status()).toBe(415);
    const big = await request.post('/api/test-runs', { data: { tests: ['x'.repeat(20_000)] } });
    expect(big.status()).toBe(413);
  });

  /**
   * Steps:
   * 1. GET a run id the site neither started nor lists.
   * 2. Check 404, and that the answer must not be cached.
   */
  test('knows only its own runs', async ({ request }) => {
    const response = await request.get('/api/test-runs/1');
    expect(response.status()).toBe(404);
    expect(response.headers()['cache-control']).toBe('no-store');
  });
});
