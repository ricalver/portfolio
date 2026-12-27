/**
 * The profile photo in the home page hero: where it comes from and how it shows.
 *
 * The suite's `stubPhoto` fixture answers every `/_next/image` request with a local
 * placeholder, so these tests check the wiring (which address the site asks for, and how
 * the image is shown) without depending on GitHub or on the photo itself.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures';

/** The GitHub avatar address the site is configured with, by account id. */
const githubAvatar = 'https://avatars.githubusercontent.com/u/26770808';

test.describe('profile photo', () => {
  /**
   * Steps:
   * 1. Open the home page.
   * 2. Find the photo by its alt text, as a screen reader would announce it.
   * 3. Check it has loaded (the placeholder's natural width is above zero) and is visible.
   */
  test('shows in the hero with alt text', async ({ page }) => {
    await page.goto('/');
    const photo = page.getByRole('img', { name: 'Photo of Richard Calvert' });

    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. Read the photo's `src`, which points at this site's image service.
   * 3. Check the `url` it asks that service for is the GitHub avatar, so the visitor's browser
   *    never contacts GitHub directly and a new GitHub photo flows through to the site.
   */
  test('is fetched from GitHub through the site, not by the browser', async ({ page }) => {
    await page.goto('/');
    const src = await page
      .getByRole('img', { name: 'Photo of Richard Calvert' })
      .getAttribute('src');

    expect(src).not.toBeNull();
    const requested = new URL(src ?? '', page.url());
    expect(requested.origin).toBe(new URL(page.url()).origin);
    expect(requested.pathname).toBe('/_next/image');
    const source = new URL(requested.searchParams.get('url') ?? '');
    expect(`${source.origin}${source.pathname}`).toBe(githubAvatar);
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. Check the photo is drawn as a circle (50% corner radius) and is square.
   */
  test('is a circle', async ({ page }) => {
    await page.goto('/');
    const photo = page.getByRole('img', { name: 'Photo of Richard Calvert' });

    const radius = await photo.evaluate((img) => getComputedStyle(img).borderRadius);
    expect(radius).toBe('50%');
    const box = await photo.boundingBox();
    expect(box?.width).toBeCloseTo(box?.height ?? 0, 0);
  });
});
