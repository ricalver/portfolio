/**
 * What `/_next/static` gives away: no source maps (they would publish the original source
 * and server paths), and no way to climb out of the static folder into the server build,
 * the app's files or `.env`.
 *
 * @packageDocumentation
 */

import http from 'node:http';
import https from 'node:https';
import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** 404 from the site, or 403 when Cloudflare blocks the probe before it reaches the site. */
const notServed = [403, 404];

/** Requests `path` from the site exactly as written, with no URL parsing in between. */
function rawGet(site: string, path: string): Promise<{ status: number; body: string }> {
  const { protocol, hostname, port } = new URL(site);
  const get = protocol === 'https:' ? https.get : http.get;
  return new Promise((resolve, reject) => {
    get({ hostname, port, path }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
    }).on('error', reject);
  });
}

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

  // `%2e%2e` counts as `..` in a URL, so fetch and Playwright resolve it before they send it.
  // `rawGet` sends each path as written.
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
    test(`GET ${path} does not leave the static folder`, async ({ baseURL }) => {
      const { status, body } = await rawGet(baseURL ?? '', path);
      expect(notServed).toContain(status);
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
