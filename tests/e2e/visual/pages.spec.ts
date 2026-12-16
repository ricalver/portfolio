/**
 * Visual `@visual`: full-page screenshots of every page, light and dark, compared with the
 * baselines in `__screenshots__`. Linux only; refresh with `pnpm e2e:docker --update-snapshots`.
 *
 * Variations: each test runs in light and dark colour schemes, for every page in `sitePages`,
 * in two projects: `visual-desktop` (Desktop Chrome) and `visual-mobile` (Pixel 7). That is
 * eight baselines. The comparison allows no pixel difference at all, so any change to the look
 * fails until a new baseline is reviewed and committed. The profile photo is the local
 * placeholder from the `stubPhoto` fixture, so a new GitHub photo never breaks a baseline.
 *
 * @packageDocumentation
 */

import { expect, sitePages, test } from '../fixtures';

test.describe('visual @visual', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const sitePage of sitePages) {
      /**
       * Steps (once per page, colour scheme and project):
       * 1. Set the colour scheme, and reduced motion so every block is already standing.
       * 2. Open the page, wait for the h1, the web fonts and every image to finish loading.
       * 3. Take a full-page screenshot and compare it with the stored baseline.
       */
      test(`${sitePage.name} ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(() => page.evaluate(() => [...document.images].every((image) => image.complete)))
          .toBe(true);

        await expect(page).toHaveScreenshot(`${sitePage.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});
