/**
 * Accessibility: an axe scan of every page in light and dark mode, and of the form showing
 * errors, must find no serious or critical violations.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, sitePages, test } from '../fixtures';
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
