/**
 * What `/_next/static` gives away: no source maps (they would publish the original source
 * and server paths), and no way to climb out of the static folder into the server build,
 * the app's files or `.env`.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** 404 from the site, or 403 when Cloudflare blocks the probe before it reaches the site. */
const notServed = [403, 404];

test.describe('static files', () => {
  test('no source maps are served for the page scripts', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const scripts = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map(
      (m) => m[1] ?? '',
    );
    expect(scripts.length, 'the home page loads its scripts from /_next/static').toBeGreaterThan(0);

    for (const script of scripts) {
      const js = await request.get(script);
      expect(js.status(), script).toBe(200);
      expect(await js.text(), `${script} points at no source map`).not.toMatch(/sourceMappingURL=/);
      expect(js.headers()['sourcemap'], script).toBeUndefined();
      expect(js.headers()['x-sourcemap'], script).toBeUndefined();

      const map = await request.get(`${script}.map`);
      expect(map.status(), `${script}.map`).toBe(404);
    }
  });

  // Encoded, so the client sends them as written instead of resolving the dots itself.
  const traversals = [
    '/_next/static/%2e%2e/%2e%2e/%2e%2e/.env',
    '/_next/static/..%2f..%2f..%2f.env',
    '/_next/static/chunks/..%2f..%2f..%2fserver.js',
    '/_next/static/%2e%2e/server/app/page.js',
    '/_next/static/%2e%2e/%2e%2e/package.json',
    '/_next/%2e%2e/server.js',
    '/_next/static/%252e%252e/%252e%252e/.env',
  ];

  for (const path of traversals) {
    test(`GET ${path} does not leave the static folder`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(notServed).toContain(response.status());
      const body = await response.text();
      expect(body).not.toMatch(/^[A-Z][A-Z0-9_]*=/m);
      expect(body).not.toMatch(/require\(|"dependencies"\s*:/);
    });
  }

  for (const path of [
    '/server.js',
    '/package.json',
    '/.next/server/app/page.js',
    '/.next/BUILD_ID',
  ]) {
    test(`GET ${path} is not found`, async ({ request }) => {
      expect(notServed).toContain((await request.get(path, { maxRedirects: 0 })).status());
    });
  }
});
