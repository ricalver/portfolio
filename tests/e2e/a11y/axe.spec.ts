/**
 * Accessibility: an axe scan of every page in light and dark mode, and of the form showing
 * errors, must find no serious or critical violations.
 *
 * axe checks the rendered page against the WCAG 2.2 A and AA rules: color contrast, labels,
 * landmarks, heading order, ARIA use and more. Minor and moderate findings are reported by
 * axe but do not fail the test.
 *
 * Variations: each test runs in light and dark color schemes (contrast differs), for every
 * page in `sitePages`, and in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation). Reduced motion is on so no block is mid-animation.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, sitePages, test } from '@portfolio/e2e/fixtures';
import type AxeBuilder from '@axe-core/playwright';

const blocking = new Set(['serious', 'critical']);

async function blockingViolations(page: Page, makeAxeBuilder: () => AxeBuilder) {
  const results = await makeAxeBuilder().analyze();
  return results.violations
    .filter((violation) => blocking.has(violation.impact ?? ''))
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(' ')),
    }));
}

test.describe('accessibility', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const sitePage of sitePages) {
      /**
       * Steps (once per page and color scheme):
       * 1. Set the color scheme and reduced motion, then open the page.
       * 2. Wait for the h1, so the page has rendered.
       * 3. Run axe and check there are no serious or critical violations.
       */
      test(`${sitePage.name} in ${scheme} mode has no serious or critical violations`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

        expect(await blockingViolations(page, makeAxeBuilder)).toEqual([]);
      });
    }

    /**
     * Steps (once per color scheme):
     * 1. Set the color scheme and reduced motion, then open /contact.
     * 2. Press Send on the empty form and wait until the name field is marked invalid.
     * 3. Run axe with every error showing and check there are no serious or critical
     *    violations, so the red error text has enough contrast in both schemes.
     */
    test(`contact form errors in ${scheme} mode have no serious or critical violations`, async ({
      page,
      contactPage,
      makeAxeBuilder,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await contactPage.goto();
      await contactPage.submit.click();
      await expect(contactPage.name).toHaveAttribute('aria-invalid', 'true');

      expect(await blockingViolations(page, makeAxeBuilder)).toEqual([]);
    });
  }
});
