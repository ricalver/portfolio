/**
 * The security headers on every kind of response: pages, the 404 page, the API and static
 * files. Also checks that sending them has not made the static pages render per request.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** One address of each kind, a page, an API route and a file among them. */
const paths = [
  '/',
  '/tests',
  '/contact',
  '/privacy',
  '/terms',
  '/no-such-page',
  '/api/test-runs',
  '/robots.txt',
  '/badges/ci.svg',
];

/** Pages Next.js renders at build time and serves from its cache. */
const staticPages = ['/', '/contact', '/privacy', '/terms'];

test.describe('security headers', () => {
  for (const path of paths) {
    test(`${path} sends them`, async ({ request }) => {
      const headers = (await request.get(path)).headers();

      expect.soft(headers['x-content-type-options']).toBe('nosniff');
      expect.soft(headers['x-frame-options']).toBe('DENY');
      expect.soft(headers['cross-origin-opener-policy']).toBe('same-origin');
      expect.soft(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect.soft(headers['permissions-policy']).toContain('microphone=(self)');
      expect.soft(headers['permissions-policy']).toContain('camera=()');

      const policy = headers['content-security-policy-report-only'];
      expect.soft(policy).toContain("default-src 'self'");
      expect.soft(policy).toContain("object-src 'none'");
      expect.soft(policy).toContain("frame-ancestors 'none'");
      expect.soft(policy, 'the production policy never allows eval').not.toContain('unsafe-eval');
    });
  }

  test('the badge keeps its own, stricter enforced policy', async ({ request }) => {
    const headers = (await request.get('/badges/ci.svg')).headers();
    expect(headers['content-security-policy']).toContain("default-src 'none'");
  });

  for (const path of staticPages) {
    test(`${path} is still a cached static page`, async ({ request }) => {
      const headers = (await request.get(path)).headers();
      expect(headers['x-nextjs-prerender']).toContain('1');
      expect(headers['cache-control']).toContain('s-maxage=');
    });
  }
});
