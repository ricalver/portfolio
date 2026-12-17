/**
 * Static assets and the image service called directly, the way browsers that skip the page's
 * `<link>` tags, crawlers and scanners do.
 *
 * - `/favicon.ico` is the address every browser and crawler tries first. It must be a real
 *   icon, not a 404 page.
 * - `/_next/image` resizes the profile photo. It must offer only the widths and quality the
 *   page uses, so nobody can make the host resize to sizes the site never shows.
 *
 * None of these tests reach GitHub: every request they send is refused before the image
 * service fetches anything, or is for a file the site serves itself.
 *
 * Variations: they run once, in the `api` project, since no browser is involved.
 *
 * @packageDocumentation
 */

import { expect, test } from '../fixtures/api-logging';

test.describe('favicon', () => {
  /**
   * Steps:
   * 1. GET `/favicon.ico` with no page involved.
   * 2. Check 200 and an icon content type.
   */
  test('is served at /favicon.ico', async ({ request }) => {
    const response = await request.get('/favicon.ico');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/x-icon');
  });
});
