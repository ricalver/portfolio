/**
 * The favicon, the header's two colour pickers and the light/dark toggle (page background and company boxes),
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
   * 2. Check the header holds no image: the site icon is the tab's favicon instead.
   * 3. Check the page links a PNG favicon and that the address serves an image.
   */
  test('the site icon is the favicon, not part of the header', async ({ page, request }) => {
    await expect(page.getByRole('banner').locator('img')).toHaveCount(0);
    const href = await page.locator('link[rel="icon"][type="image/png"]').getAttribute('href');
    expect(href).toBeTruthy();
    const response = await request.get(href ?? '');
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toBe('image/png');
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

  /**
   * Steps:
   * 1. Choose a near-black background, #101010, through the hex field.
   * 2. Check the body text is now light: its contrast with the background is at least 4.5:1.
   * 3. Check the company boxes, still the default colour, kept readable text too.
   */
  test('text turns light on a dark background and stays readable in the boxes', async ({
    page,
  }) => {
    await chooseColor(page, 'Background colour', '101010');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#101010');

    const body = await contrastOf(page, 'body');
    expect(body).toBeGreaterThanOrEqual(4.5);
    const box = await contrastOf(page, '.employer-summary', '.employer-card');
    expect(box).toBeGreaterThanOrEqual(4.5);
  });

  /**
   * Steps:
   * 1. Start in light mode, check the "Dark mode" switch sits left of the colour pickers, then
   *    switch it on and check it reports itself as on.
   * 2. Check the page background is the dark palette's (#0d141c).
   * 3. Reload and check dark mode stayed.
   * 4. Press it again and check the light palette's background (#f4f6f9) is back.
   */
  test('the dark mode toggle switches palettes and is remembered', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    const toggle = page.getByRole('switch', { name: 'Dark mode' });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    const [switchBox, pickerBox] = await Promise.all([
      toggle.boundingBox(),
      page.getByRole('button', { name: 'Background colour' }).boundingBox(),
    ]);
    expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(pickerBox!.x);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(13, 20, 28)');

    await page.reload();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(13, 20, 28)');
    await page.getByRole('switch', { name: 'Dark mode' }).click();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 246, 249)');
  });

  /**
   * Steps:
   * 1. In light mode, pick a pale blue background, #dbeafe.
   * 2. Switch to dark mode and check the background is now a dark blue (bluest channel
   *    highest, and light text on it), not the default dark colour.
   * 3. Switch back and check the original pale blue returned exactly.
   */
  test('the toggle keeps a picked colour, as its dark counterpart', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await chooseColor(page, 'Background colour', 'dbeafe');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#dbeafe');
    await page.keyboard.press('Escape');

    await page.getByRole('switch', { name: 'Dark mode' }).click();
    const dark = await rootVariable(page, '--paper');
    expect(dark).not.toBe('#dbeafe');
    expect(dark).not.toBe('#0d141c');
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(dark.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
    expect(await contrastOf(page, 'body')).toBeGreaterThanOrEqual(4.5);

    await page.getByRole('switch', { name: 'Dark mode' }).click();
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#dbeafe');
  });
});

/**
 * The WCAG contrast between an element's text colour and a background colour, both read
 * from the rendered page.
 *
 * @param text - Selector for the element whose text colour counts.
 * @param background - Selector for the element whose background counts; the text's own
 *   element unless given.
 */
function contrastOf(page: Page, text: string, background = text) {
  return page.evaluate(
    ([textSelector, backgroundSelector]) => {
      const rgb = (value: string) => (value.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
      const lum = (value: string) => {
        const [r = 0, g = 0, b = 0] = rgb(value).map((c) => {
          const s = c / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const fg = getComputedStyle(document.querySelector(textSelector)!).color;
      const bg = getComputedStyle(document.querySelector(backgroundSelector)!).backgroundColor;
      const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    },
    [text, background] as const,
  );
}
