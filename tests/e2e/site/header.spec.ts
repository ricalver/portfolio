/**
 * The header's site icon and its two colour pickers (page background and company boxes),
 * which use the vanilla-colorful web components.
 *
 * The pickers are driven through their hex field, as a keyboard user would, because dragging
 * inside the colour square lands on different colours at different window sizes.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

/** The resolved value of a CSS variable on <html>. */
function rootVariable(page: Page, name: string) {
  return page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );
}

/**
 * Opens a picker and types a colour into its hex field. Waits for the vanilla-colorful
 * elements to be defined first: typing into the field before then is not seen.
 */
async function chooseColor(page: Page, label: string, hex: string) {
  await page.waitForFunction(() => customElements.get('hex-input') !== undefined);
  await page.getByRole('button', { name: label }).click();
  const field = page.getByRole('textbox', { name: `${label}, hex value` });
  await field.fill(hex);
  await field.press('Enter');
}

test.describe('header', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. Check the home link, named "Richard Calvert", holds the site icon and that it loaded.
   */
  test('shows the site icon beside the name', async ({ page }) => {
    const icon = page
      .getByRole('banner')
      .getByRole('link', { name: 'Richard Calvert' })
      .locator('img');
    await expect(icon).toBeVisible();
    await expect
      .poll(() => icon.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  /**
   * Steps:
   * 1. Press the "Background colour" button and check it reports itself as expanded.
   * 2. Check the panel shows the colour square (the `hex-color-picker` element) and hex field.
   * 3. Press Escape and check the panel closes and focus returns to the button.
   */
  test('a picker opens and closes from the keyboard', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Background colour' });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('hex-color-picker')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Background colour, hex value' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
  });

  /**
   * Steps:
   * 1. Choose #203040 as the background colour through the hex field.
   * 2. Check `--paper` on <html> and the page's actual background are that colour.
   * 3. Reload and check the colour stayed (it is saved in localStorage).
   * 4. Open the picker again, press Reset, and check the page is back to its own colour.
   */
  test('the background colour applies, persists and resets', async ({ page }) => {
    const original = await rootVariable(page, '--paper');

    await chooseColor(page, 'Background colour', '203040');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#203040');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(32, 48, 64)');

    await page.reload();
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#203040');

    await page.getByRole('button', { name: 'Background colour' }).click();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect.poll(() => rootVariable(page, '--paper')).toBe(original);
  });

  /**
   * Steps:
   * 1. Choose #fdf2e9 as the company box colour through the hex field.
   * 2. Check the first company box on the timeline now has that background.
   */
  test('the company box colour applies to every box', async ({ page }) => {
    await chooseColor(page, 'Company box colour', 'fdf2e9');
    const boxes = page.locator('.employer-card');
    await expect(boxes.first()).toHaveCSS('background-color', 'rgb(253, 242, 233)');
    await expect(boxes.last()).toHaveCSS('background-color', 'rgb(253, 242, 233)');
  });
});
