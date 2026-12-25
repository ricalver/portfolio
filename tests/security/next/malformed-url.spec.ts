/**
 * Addresses with broken percent escapes, such as a lone `%`, cannot be decoded. Next.js throws
 * on them while reading a dynamic route's parameters, so without a check the visitor gets a
 * 500 and the server logs an error. They must get a 4xx like any other bad request.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** Malformed escapes, on a dynamic route and on plain pages. */
const paths = [
  '/api/test-runs/%',
  '/api/test-runs/%zz',
  '/api/test-runs/%E0%A4',
  '/api/test-runs/1%',
  '/%',
  '/contact/%',
];

test.describe('malformed percent escapes', () => {
  for (const path of paths) {
    test(`${path} gets a client error`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBeGreaterThanOrEqual(400);
      expect(response.status()).toBeLessThan(500);
    });
  }

  test('a run id with a valid escape still gets its usual answer', async ({ request }) => {
    const response = await request.get('/api/test-runs/%31');
    expect(response.status()).toBe(404);
  });
});
