/**
 * Probes against Next.js server actions and React Server Components.
 *
 * Scanners send `POST /` with a `Next-Action` header and a crafted React Flight payload,
 * hoping to reach a server function or trip the payload decoder (the "React2Shell" class of
 * bug, CVE-2025-55182). This site has one server action: the no-JavaScript contact form.
 *
 * Every probe must get a clean answer: a 4xx (or the plain page, for a POST without an
 * action), never a 5xx, with no stack trace, server path or the probe's own text in the body.
 * The probes are harmless: they only carry a marker string, never code to run.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

const marker = 'security-probe-7c1e';

/** A Flight chunk shaped like the published probes: a fake thenable that walks `__proto__`. */
const flightChunk = JSON.stringify({
  then: '$1:__proto__:then',
  status: 'resolved_model',
  reason: -1,
  value: `{"then":"$B0","marker":"${marker}"}`,
});

const boundary = 'probe-boundary';
const multipartBody = [
  `--${boundary}`,
  'Content-Disposition: form-data; name="0"',
  '',
  flightChunk,
  `--${boundary}`,
  'Content-Disposition: form-data; name="1"',
  '',
  '"$@0"',
  `--${boundary}--`,
  '',
].join('\r\n');

/** Action IDs: malformed, and well formed (42 hex characters) but unknown. */
const actionIds = ['x', '0'.repeat(40), `7f${'0'.repeat(40)}`];

const bodies = [
  {
    name: 'multipart Flight payload',
    type: `multipart/form-data; boundary=${boundary}`,
    data: multipartBody,
  },
  { name: 'text Flight payload', type: 'text/plain;charset=UTF-8', data: `[${flightChunk}]` },
  {
    name: 'form fields',
    type: 'application/x-www-form-urlencoded',
    data: `0=${encodeURIComponent(flightChunk)}`,
  },
];

/** Signs that the server told the caller more than it should. */
const internalsSigns: RegExp[] = [
  /\bat .+\.js:\d+:\d+/, // a stack frame
  /node_modules/,
  /\.next\/server/,
  /\/app\/apps\/web/,
  new RegExp(marker),
];

async function expectCleanAnswer(response: { status(): number; text(): Promise<string> }) {
  expect(response.status(), 'no probe may cause a server error').toBeLessThan(500);
  const body = await response.text();
  for (const sign of internalsSigns) expect(body).not.toMatch(sign);
}

test.describe('server action probes get a clean 4xx', () => {
  for (const path of ['/', '/contact']) {
    for (const id of actionIds) {
      for (const body of bodies) {
        test(`POST ${path}, Next-Action ${id.slice(0, 8)}…, ${body.name}`, async ({ request }) => {
          const response = await request.post(path, {
            headers: { 'Next-Action': id, 'Content-Type': body.type },
            data: body.data,
            maxRedirects: 0,
          });
          expect(response.status()).toBeGreaterThanOrEqual(400);
          await expectCleanAnswer(response);
        });
      }
    }
  }

  test('POST / without an action header does not run anything', async ({ request }) => {
    const response = await request.post('/', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: `probe=${marker}`,
      maxRedirects: 0,
    });
    await expectCleanAnswer(response);
  });

  test('an oversized action body is refused, not processed', async ({ request }) => {
    // next.config.ts holds server actions to a 32 KB body.
    const response = await request.post('/contact', {
      headers: { 'Next-Action': `7f${'0'.repeat(40)}`, 'Content-Type': 'text/plain;charset=UTF-8' },
      data: `["${'a'.repeat(64 * 1024)}"]`,
      maxRedirects: 0,
    });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    await expectCleanAnswer(response);
  });
});
