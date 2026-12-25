/**
 * `POST /api/contact` called directly, the way a script or an attacker would, with no browser
 * and no form: the endpoint must apply every rule itself.
 *
 * These tests use Playwright's `request` fixture, an HTTP client that shares the config's
 * `baseURL`. Each sends one request and checks the status code and JSON body. Every request
 * and response is logged (see `fixtures/api-logging.ts`).
 *
 * Variations: they run once, in the `api` project, since no browser is involved.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';
import { newVisitor } from '@portfolio/e2e/fixtures/visitor';

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: 'https://example.com/jobs/123',
  message: 'Hi Richard, we have a senior SDET role on our voice platform team.',
};

test.describe('contact endpoint', () => {
  /**
   * Steps:
   * 1. POST a valid message as JSON.
   * 2. Check 200, `{ status: 'sent' }`, and that the answer must not be cached.
   */
  test('accepts a valid message', async ({ request }) => {
    const response = await request.post('/api/contact', {
      data: valid,
      headers: newVisitor(),
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'sent' });
    expect(response.headers()['cache-control']).toBe('no-store');
  });

  /**
   * Steps:
   * 1. POST valid messages as one visitor until one is refused, at most ten.
   * 2. Check the refusal is a 429 that says how long to wait.
   * 3. POST as another visitor and check 200: only the first visitor is held up.
   */
  test('limits how many messages one visitor can send', async ({ request }) => {
    const headers = newVisitor();
    let response = await request.post('/api/contact', { data: valid, headers });
    for (let sent = 1; sent < 10 && response.ok(); sent += 1) {
      response = await request.post('/api/contact', { data: valid, headers });
    }
    expect(response.status()).toBe(429);
    expect(Number(response.headers()['retry-after'])).toBeGreaterThan(60 * 60);

    const other = await request.post('/api/contact', { data: valid, headers: newVisitor() });
    expect(other.status()).toBe(200);
  });

  /**
   * Steps:
   * 1. POST HTML in the name, a script tag in the message, a `javascript:` job link and an
   *    email carrying a second header line, all at once.
   * 2. Check 422 and an error for each of the four fields.
   */
  test('rejects HTML and injection payloads in every field', async ({ request }) => {
    const response = await request.post('/api/contact', {
      data: {
        name: '<b>Jane</b>',
        email: 'jane@example.com\r\nBcc: victim@example.com',
        jobUrl: 'javascript:alert(1)',
        message: 'Hello <script>alert(1)</script> there',
      },
    });
    expect(response.status()).toBe(422);
    const body = (await response.json()) as { errors: Record<string, string> };
    expect(Object.keys(body.errors).sort()).toEqual(['email', 'jobUrl', 'message', 'name']);
  });

  /**
   * Steps:
   * 1. POST a valid message with an Origin header of another site.
   * 2. Check 403: a page elsewhere cannot use this endpoint.
   */
  test('refuses a post from another site', async ({ request }) => {
    const response = await request.post('/api/contact', {
      data: valid,
      headers: { origin: 'https://evil.example' },
    });
    expect(response.status()).toBe(403);
  });

  /**
   * Steps:
   * 1. POST the fields as an ordinary HTML form would (form-encoded), as a cross-site form
   *    could without any preflight.
   * 2. Check 415: only JSON is accepted.
   */
  test('refuses form-encoded posts', async ({ request }) => {
    const response = await request.post('/api/contact', { form: valid });
    expect(response.status()).toBe(415);
  });

  /**
   * Steps:
   * 1. POST a body over 32 KB.
   * 2. Check 413.
   */
  test('refuses a body that is too large', async ({ request }) => {
    const response = await request.post('/api/contact', {
      data: { ...valid, message: 'x'.repeat(40_000) },
    });
    expect(response.status()).toBe(413);
  });

  /**
   * Steps:
   * 1. Send GET instead of POST.
   * 2. Check 405: the endpoint only takes posts.
   */
  test('only accepts POST', async ({ request }) => {
    const response = await request.get('/api/contact');
    expect(response.status()).toBe(405);
  });
});
