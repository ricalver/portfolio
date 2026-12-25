/**
 * The SIP call diagram (the "ladder") in the home page hero: shown beside the headline on wide
 * screens, left out on phones and small screens, where it is too narrow to read.
 *
 * Each test sets its own window size, so the result does not depend on the project's device.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures';

/** The diagram, by the accessible name its SVG title gives it. */
const diagramName = 'A SIP call between a caller and an IVR';

test.describe('call diagram', () => {
  /**
   * Steps:
   * 1. Open the home page in a 1280 by 800 window.
   * 2. Check the diagram is visible.
   */
  test('shows on a wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('img', { name: diagramName })).toBeVisible();
  });

  /**
   * Steps:
   * 1. Open the home page in a 390 by 844 window (a phone), then at 768 by 1024 (the widest
   *    small screen, where the hero becomes one column).
   * 2. Check the diagram is hidden both times, and so is its caption.
   */
  test('is hidden on phones and small screens', async ({ page }) => {
    for (const size of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/');
      await expect(page.getByRole('img', { name: diagramName })).toBeHidden();
      await expect(page.getByText('Every interaction gets a test,', { exact: false })).toBeHidden();
    }
  });
});
