/**
 * Crawler files served the way a search engine or LLM crawler asks for them: `robots.txt`,
 * `sitemap.xml` and `llms.txt` at the site root.
 *
 * Variations: they run once, in the `api` project, since no browser is involved.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';
import { sitePages } from '@portfolio/e2e/fixtures/pages';

const origin = 'https://rcalvert.dev';

test.describe('robots.txt', () => {
  /**
   * Steps:
   * 1. GET `/robots.txt`.
   * 2. Check 200, plain text, every crawler allowed, the API and badge proxy disallowed, and
   *    the sitemap on the live domain.
   */
  test('allows the pages and names the sitemap', async ({ request }) => {
    const response = await request.get('/robots.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^text\/plain/);
    const body = await response.text();
    expect(body).toMatch(/^User-Agent: \*$/m);
    expect(body).toMatch(/^Allow: \/$/m);
    expect(body).toMatch(/^Disallow: \/api\/$/m);
    expect(body).toMatch(/^Disallow: \/badges\/$/m);
    expect(body).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });
});

test.describe('sitemap.xml', () => {
  /**
   * Steps:
   * 1. GET `/sitemap.xml` and read every `<loc>`.
   * 2. Check it lists every page in `sitePages` on the live domain, and nothing else.
   * 3. GET each listed path on the server under test and check it answers 200.
   */
  test('lists every page, and every listed page loads', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/xml/);
    const locs = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect([...locs].sort()).toEqual(sitePages.map((page) => `${origin}${page.path}`).sort());

    for (const loc of locs) {
      const path = new URL(loc ?? '').pathname;
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });
});

test.describe('link previews', () => {
  /**
   * Steps:
   * 1. GET every page in `sitePages` and read its Open Graph tags.
   * 2. Check each has its own title and address, a description and the image.
   * 3. GET the image and check it is a PNG.
   */
  test('every page has a title, description and image to share', async ({ request }) => {
    const titles = new Set<string>();
    let image = '';
    for (const { path } of sitePages) {
      const html = await (await request.get(path)).text();
      const tag = (name: string) =>
        new RegExp(`<meta property="og:${name}" content="([^"]+)"`).exec(html)?.[1] ?? '';
      expect(new URL(tag('url')).href, path).toBe(`${origin}${path}`);
      expect(tag('description'), path).not.toBe('');
      titles.add(tag('title'));
      image = tag('image');
      expect(image, path).toContain('/opengraph-image.png');
    }
    titles.delete('');
    expect(titles.size).toBe(sitePages.length);

    const { pathname, search } = new URL(image);
    const response = await request.get(pathname + search);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  });
});

test.describe('llms.txt', () => {
  /**
   * Steps:
   * 1. GET `/llms.txt`.
   * 2. Check 200, plain text, an H1 with the owner's name and a one-line summary.
   * 3. Check every link on the site's own domain loads on the server under test.
   */
  test('summarizes the site and its links load', async ({ request }) => {
    const response = await request.get('/llms.txt');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^text\/plain/);
    const body = await response.text();
    expect(body).toMatch(/^# Richard Calvert\n\n> .+/);

    const ownLinks = [...body.matchAll(/\]\((https:\/\/rcalvert\.dev[^)]*)\)/g)].map((m) => m[1]);
    expect(ownLinks.length).toBeGreaterThan(0);
    for (const link of ownLinks) {
      const path = new URL(link ?? '').pathname;
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });
});
