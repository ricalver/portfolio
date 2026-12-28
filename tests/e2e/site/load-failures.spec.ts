/**
 * What a visitor sees when files a page loads later are missing, as after a deploy while the
 * page was open: the part that needs them says so, and the rest of the page stays.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

/**
 * Opens `path` with every script missing except those its HTML names.
 *
 * @returns Brings the scripts back.
 */
async function openWithoutLaterScripts(page: Page, path: string) {
  const html = await (await page.request.get(path)).text();
  const missing = ({ pathname }: URL) => pathname.endsWith('.js') && !html.includes(pathname);
  await page.route(missing, (route) => route.fulfill({ status: 404 }));
  await page.goto(path);
  return () => page.unroute(missing);
}

test.describe('missing files', () => {
  // The browser's line for each missing file, and the loader's own error, which
  // Firefox prints as "Error" alone.
  // One pattern: Playwright would read a pair as a value and its options.
  test.use({ allowedConsoleErrors: [/404|Failed to load chunk|^Error$/] });

  /**
   * Steps:
   * 1. Open `/tests` with the charts' script missing.
   * 2. Check the history says so, and still has its table.
   */
  test('charts that do not load leave the rest of the page', async ({ page }) => {
    await openWithoutLaterScripts(page, '/tests');

    const history = page.getByRole('region', { name: 'Run history' });
    await expect(history.getByText('The charts did not load.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Test runs' })).toBeVisible();
    await history.getByRole('button', { name: 'Show as a table' }).click();
    await expect(history.getByRole('table', { name: 'Run history' })).toBeVisible();
  });

  /**
   * Steps:
   * 1. Open the home page with every other page's script missing, and go to Contact.
   * 2. Check the error page shows inside the site's header and footer.
   * 3. Bring the scripts back, try again and get the Contact page.
   */
  test('a page that does not load shows the error page, which recovers', async ({ page }) => {
    const bringBack = await openWithoutLaterScripts(page, '/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'Contact' }).click();

    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Something went wrong');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeVisible();

    await bringBack();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(heading).toHaveText('Let’s talk');
  });
});
