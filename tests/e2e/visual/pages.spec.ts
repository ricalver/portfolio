/**
 * Visual `@visual`: full-page screenshots of every page, light and dark, compared with the
 * baselines in `__screenshots__`. Linux only; refresh with `pnpm e2e:docker --update-snapshots`.
 *
 * Variations: each test runs in light and dark color schemes, for every page in `sitePages`,
 * in two projects: `visual-desktop` (Desktop Chrome) and `visual-mobile` (Pixel 7). That is
 * four baselines per page. The comparison allows no pixel difference at all, so any change to the look
 * fails until a new baseline is reviewed and committed. The profile photo is the local
 * placeholder from the `stubPhoto` fixture, so a new GitHub photo never breaks a baseline.
 *
 * @packageDocumentation
 */

import { fileURLToPath } from 'node:url';
import { expect, sitePages, test } from '@portfolio/e2e/fixtures';

/** Steadies the fixed backdrop for full-page screenshots (see the file's comment). */
const screenshotStyle = fileURLToPath(new URL('./screenshot.css', import.meta.url));

test.describe('visual @visual', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const sitePage of sitePages) {
      /**
       * Steps (once per page, color scheme and project):
       * 1. Set the color scheme, and reduced motion so every block is already standing.
       * 2. Open the page, wait for the h1, the web fonts, every image and any charts to load.
       * 3. Take a full-page screenshot, with the backdrop drawn as part of the page, and compare
       *    it with the stored baseline.
       */
      test(`${sitePage.name} ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(() => page.evaluate(() => [...document.images].every((image) => image.complete)))
          .toBe(true);
        await expect(page.getByText(/^Loading the/)).toHaveCount(0);

        await expect(page).toHaveScreenshot(`${sitePage.name}-${scheme}.png`, {
          fullPage: true,
          stylePath: screenshotStyle,
        });
      });
    }
  }
});
