/**
 * The share button on the profile photo and its menu of react-share buttons.
 *
 * No test reaches a real network: the LinkedIn test answers the popup's request itself.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation), except copy-to-clipboard, which only Chromium lets
 * a test grant permission for.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures';

const networks = ['Share on LinkedIn', 'Share on X', 'Share on Facebook', 'Share by email'];

test.describe('share menu', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  /**
   * Steps:
   * 1. Check the share button sits on the photo, over its bottom-right quarter.
   * 2. Press it and check the menu lists each network plus Copy link.
   * 3. Press Escape and check the menu closes and focus returns to the share button.
   */
  test('opens from the photo with each network', async ({ page }) => {
    const photo = page.getByRole('img', { name: 'Photo of Richard Calvert' });
    const share = page.getByRole('button', { name: 'Share this page' });
    const photoBox = await photo.boundingBox();
    const shareBox = await share.boundingBox();
    expect(photoBox && shareBox).toBeTruthy();
    if (photoBox && shareBox) {
      expect(shareBox.x + shareBox.width / 2).toBeGreaterThan(photoBox.x + photoBox.width / 2);
      expect(shareBox.y + shareBox.height / 2).toBeGreaterThan(photoBox.y + photoBox.height / 2);
    }

    await share.click();
    for (const name of [...networks, 'Copy link']) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }

    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Share on LinkedIn' })).toBeHidden();
    await expect(share).toBeFocused();
  });

  /**
   * Steps:
   * 1. Answer any request to linkedin.com with a blank page, so no real request leaves.
   * 2. Open the menu and press "Share on LinkedIn".
   * 3. Check the popup asked LinkedIn's share address once, with the live site as the url.
   */
  test('LinkedIn opens its share page for the live site', async ({ page, context }) => {
    const requested: string[] = [];
    await context.route(/^https:\/\/([a-z]+\.)?linkedin\.com\//, (route) => {
      requested.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: '<title>stub</title>' });
    });
    await page.getByRole('button', { name: 'Share this page' }).click();
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      page.getByRole('button', { name: 'Share on LinkedIn' }).click(),
    ]);
    await popup.waitForLoadState();

    expect(requested).toHaveLength(1);
    const shared = new URL(requested[0] ?? '');
    expect(shared.hostname).toMatch(/linkedin\.com$/);
    expect(shared.pathname).toBe('/shareArticle');
    expect(shared.searchParams.get('url')).toBe('https://rcalvert.dev/');
  });

  /**
   * Steps:
   * 1. Grant clipboard permission (Chromium only).
   * 2. Open the menu and press Copy link.
   * 3. Check "Link copied." is announced and the clipboard holds the live site address.
   */
  test('Copy link puts the site address on the clipboard', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test grant clipboard access.');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Share this page' }).click();
    await page.getByRole('button', { name: 'Copy link' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Link copied.' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://rcalvert.dev/');
  });
});
