/**
 * Visual `@visual`: full-page screenshots of every page, light and dark, compared with the
 * baselines in `__screenshots__`. Linux only; refresh with `pnpm e2e:docker --update-snapshots`.
 *
 * @packageDocumentation
 */

import { expect, sitePages, test } from '../fixtures';

test.describe('visual @visual', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const sitePage of sitePages) {
      test(`${sitePage.name} ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);

        await expect(page).toHaveScreenshot(`${sitePage.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});
