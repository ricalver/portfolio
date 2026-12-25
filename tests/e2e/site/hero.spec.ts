/**
 * The home page hero's layout: the name line with the profile marks, and the three numbers.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation). Each test sets its own window sizes.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

/** The top edge of each of the hero's three numbers, with its label. */
async function statTops(page: Page) {
  const hero = page.getByRole('region', { name: /Senior QA Automation Engineer/ });
  const values = hero.getByRole('definition');
  await expect(values).toHaveCount(3);
  return Promise.all(
    (await values.all()).map(async (value) => Math.round((await value.boundingBox())!.y)),
  );
}

test.describe('hero', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  /**
   * Steps:
   * 1. At 1280, 800 and 360 wide, check the GitHub and LinkedIn marks sit on the same line as
   *    the name, to its right.
   */
  test('the profile marks sit to the right of the name', async ({ page }) => {
    const hero = page.getByRole('region', { name: /Senior QA Automation Engineer/ });
    for (const width of [1280, 800, 360]) {
      await page.setViewportSize({ width, height: 900 });
      const name = (await hero.getByText('Richard Calvert', { exact: true }).boundingBox())!;
      for (const link of ['GitHub profile', 'LinkedIn profile']) {
        const mark = (await hero.getByRole('link', { name: link }).boundingBox())!;
        expect(mark.x).toBeGreaterThanOrEqual(name.x + name.width);
        expect(mark.y).toBeLessThan(name.y + name.height);
        expect(mark.y + mark.height).toBeGreaterThan(name.y);
      }
    }
  });

  /**
   * Steps:
   * 1. At 1280 and 800 wide, check the three numbers sit in one row.
   * 2. At 360 wide (a phone), check they stack in one column, one below the other.
   */
  test('the three numbers share a row, and stack on phones', async ({ page }) => {
    for (const width of [1280, 800]) {
      await page.setViewportSize({ width, height: 900 });
      const [first, ...rest] = await statTops(page);
      for (const top of rest) expect(Math.abs(top - first!)).toBeLessThan(2);
    }
    await page.setViewportSize({ width: 360, height: 800 });
    const [a, b, c] = await statTops(page);
    expect(b!).toBeGreaterThan(a!);
    expect(c!).toBeGreaterThan(b!);
  });
});
