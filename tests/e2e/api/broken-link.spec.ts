/**
 * `POST /api/broken-link` called directly, with no browser: the endpoint must apply every
 * rule itself. Delivery drops reports in the Playwright configs, so no email is sent.
 *
 * Variations: they run once, in the `api` project, since no browser is involved.
 *
 * @packageDocumentation
 */

import { expect, test } from '../fixtures/api-logging';

test.describe('broken-link endpoint', () => {
  /**
   * Steps:
   * 1. POST a path on this site and a referrer as JSON.
   * 2. Check 200, `{ status: 'sent' }`, and that the answer must not be cached.
   */
  test('accepts a report', async ({ request }) => {
    const response = await request.post('/api/broken-link', {
      data: { path: '/old-page', referrer: 'https://example.com/post' },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'sent' });
    expect(response.headers()['cache-control']).toBe('no-store');
  });

  /**
   * Steps:
   * 1. POST a path naming another host, one carrying a header line, and a `javascript:`
   *    referrer.
   * 2. Check each answers 422.
   */
  test('refuses addresses that are not a page on this site', async ({ request }) => {
    for (const data of [
      { path: '//evil.example/x', referrer: '' },
      { path: '/x\r\nBcc: victim@example.com', referrer: '' },
      { path: '/x', referrer: 'javascript:alert(1)' },
    ]) {
      const response = await request.post('/api/broken-link', { data });
      expect(response.status(), JSON.stringify(data)).toBe(422);
    }
  });

  /**
   * Steps:
   * 1. POST a report with an Origin header of another site, then one form-encoded.
   * 2. Check 403 and 415.
   */
  test('refuses posts from other sites and non-JSON bodies', async ({ request }) => {
    const data = { path: '/old-page', referrer: '' };
    const crossSite = await request.post('/api/broken-link', {
      data,
      headers: { origin: 'https://evil.example' },
    });
    expect(crossSite.status()).toBe(403);
    const form = await request.post('/api/broken-link', { form: data });
    expect(form.status()).toBe(415);
  });
});
