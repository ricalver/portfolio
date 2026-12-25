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

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** The photo address the home page asks the image service for. */
const photo = encodeURIComponent('https://avatars.githubusercontent.com/u/26770808?s=480');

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

test.describe('image service', () => {
  /**
   * Steps:
   * 1. GET the home page HTML.
   * 2. Read the photo's `srcset` and check it asks only for 128px (1x) and 256px (2x) at
   *    quality 75: the two sizes the config allows.
   */
  test('the page asks only for the allowed widths', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const srcset = /<img[^>]*alt="Photo of [^"]*"[^>]*srcSet="([^"]+)"/i.exec(html)?.[1] ?? '';
    const widths = [...srcset.matchAll(/[?&]amp;w=(\d+)|[?&]w=(\d+)/g)].map((m) => m[1] ?? m[2]);
    expect(widths).toEqual(['128', '256']);
    expect(srcset).not.toMatch(/q=(?!75\b)\d+/);
  });

  /**
   * Steps:
   * 1. GET the photo at 3840px, Next's largest default width.
   * 2. Check 400: the service refuses before fetching or resizing anything.
   */
  test('refuses widths the page does not use', async ({ request }) => {
    const response = await request.get(`/_next/image?url=${photo}&w=3840&q=75`);
    expect(response.status()).toBe(400);
  });

  /**
   * Steps:
   * 1. GET the photo at the allowed width but quality 100.
   * 2. Check 400.
   */
  test('refuses other qualities', async ({ request }) => {
    const response = await request.get(`/_next/image?url=${photo}&w=128&q=100`);
    expect(response.status()).toBe(400);
  });

  /**
   * Steps:
   * 1. Ask the service to resize the site's own `/icon.png`.
   * 2. Check 400: files from the site are served as they are, never through the optimizer.
   */
  test('refuses local files', async ({ request }) => {
    const response = await request.get(
      `/_next/image?url=${encodeURIComponent('/icon.png')}&w=128&q=75`,
    );
    expect(response.status()).toBe(400);
  });
});
