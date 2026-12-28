/**
 * The favicon, the header's color pickers and the light/dark toggle, which use the
 * vanilla-colorful web components. The background button opens two pickers, for the center
 * and the edge of the backdrop's radial gradient; the company boxes follow the center.
 *
 * The pickers are driven through their hex field, as a keyboard user would, because dragging
 * inside the color square lands on different colors at different window sizes.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

/** The resolved value of a CSS variable on <html>. */
function rootVariable(page: Page, name: string) {
  return page.evaluate(
    (variable) => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(),
    name,
  );
}

/** The hex field for each color, by its name. */
const fields = {
  center: 'Background center color',
  edge: 'Background edge color',
} as const;

/** The header button that opens each color's panel. */
const buttons = {
  center: 'Background color',
  edge: 'Background color',
} as const;

/**
 * Opens a color's panel (unless it is open already) and types a color into its hex field.
 * Waits for the vanilla-colorful elements to be defined first: typing into the field before
 * then is not seen.
 */
async function chooseColor(page: Page, color: keyof typeof fields, hex: string) {
  await page.waitForFunction(() => customElements.get('hex-input') !== undefined);
  const field = page.getByRole('textbox', { name: `${fields[color]}, hex value` });
  if (!(await field.isVisible())) await page.getByRole('button', { name: buttons[color] }).click();
  await field.fill(hex);
  await field.press('Enter');
}

/**
 * Opens the background panel and waits for its open animation (a short zoom and fade from
 * shadcn/ui's Popover) to finish, so positions measured afterward are where the panel stays.
 */
async function openBackgroundPanel(page: Page) {
  await page.getByRole('button', { name: 'Background color' }).click();
  const panel = page.getByRole('dialog', { name: 'Background color' });
  await expect(panel).toBeVisible();
  await panel.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  return panel;
}

/** The backdrop's gradient layer, as the browser resolved it. */
function backdrop(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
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
  test('favicon present', async ({ page, request }) => {
    await expect(page.getByRole('banner').locator('img')).toHaveCount(0);
    const href = await page.locator('link[rel="icon"][type="image/png"]').getAttribute('href');
    expect(href).toBeTruthy();
    const response = await request.get(href ?? '');
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toBe('image/png');
  });

  /**
   * Steps:
   * 1. Shrink the window to a small phone (320 by 568) and open the background panel.
   * 2. Check the whole panel sits inside the screen, with a margin on each side, and that
   *    anything taller than the screen scrolls inside the panel.
   * 3. Check the Center and Edge pickers sit side by side and share the width.
   * 4. Repeat with a phone turned on its side (740 by 360): the panel still ends on screen.
   */
  test('the background panel fits on small screens', async ({ page }) => {
    for (const size of [
      { width: 320, height: 568 },
      { width: 740, height: 360 },
    ]) {
      await page.setViewportSize(size);
      const button = page.getByRole('button', { name: 'Background color' });
      if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
      const panel = page.getByRole('dialog', { name: 'Background color' });
      await expect(panel).toBeVisible();
      const box = (await panel.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(8);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width - 8);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      if (size.width === 320) {
        // Both in one go: the panel is still growing as it opens, so they move between two reads.
        const [center, edge] = (await panel.evaluate((element) => {
          const [first, second] = [...element.querySelectorAll('[role="group"]')].map((group) =>
            group.getBoundingClientRect(),
          );
          return [first!, second!].map(({ x, y, width }) => ({ x, y, width }));
        })) as [{ x: number; y: number; width: number }, { x: number; y: number; width: number }];
        expect(Math.abs(center.y - edge.y)).toBeLessThan(2);
        expect(edge.x).toBeGreaterThanOrEqual(center.x + center.width);
        // Nothing in either column, such as the eyedropper, may push the panel wider.
        expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(
          0,
        );
      }
      // The last control can be scrolled into view inside the panel.
      const radius = page.getByRole('slider', { name: /Radius/ });
      await radius.scrollIntoViewIfNeeded();
      await expect(radius).toBeInViewport();
    }
  });

  /**
   * Steps:
   * 1. Press the "Background color" button and check it reports itself as expanded.
   * 2. Check the reset icon sits in the panel's top-right corner, and the panel shows two
   *    color squares (`hex-color-picker` elements), headed Center and Edge, each with its
   *    hex field.
   * 3. Press Escape and check the panel closes and focus returns to the button.
   */
  test('the background picker opens with Center and Edge, and closes from the keyboard', async ({
    page,
  }) => {
    const button = page.getByRole('button', { name: 'Background color' });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    // The reset icon sits in the panel's top-right corner.
    const panel = await page.getByRole('dialog', { name: 'Background color' }).boundingBox();
    const reset = await page.getByRole('button', { name: 'Reset colors' }).boundingBox();
    expect(panel!.x + panel!.width - (reset!.x + reset!.width)).toBeLessThan(16);
    expect(reset!.y - panel!.y).toBeLessThan(16);
    const center = page.getByRole('group', { name: 'Center' });
    const edge = page.getByRole('group', { name: 'Edge' });
    await expect(center.locator('hex-color-picker')).toBeVisible();
    await expect(edge.locator('hex-color-picker')).toBeVisible();
    await expect(
      center.getByRole('textbox', { name: `${fields.center}, hex value` }),
    ).toBeVisible();
    await expect(edge.getByRole('textbox', { name: `${fields.edge}, hex value` })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
  });

  /**
   * Steps:
   * 1. Choose #203040 for the center and #0c1014 for the edge through their hex fields.
   * 2. Check `--paper` and `--paper-edge` on <html> are those colors, the backdrop's gradient
   *    runs between them, and the page behind it is the edge color.
   * 3. Reload and check both stayed (they are saved in localStorage).
   * 4. Open the panel again, press the reset icon, and check both are back to the page's own colors.
   */
  test('the background gradient colors apply, persist and reset', async ({ page }) => {
    const original = [
      await rootVariable(page, '--paper'),
      await rootVariable(page, '--paper-edge'),
    ];

    await chooseColor(page, 'center', '203040');
    await chooseColor(page, 'edge', '0c1014');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#203040');
    await expect.poll(() => rootVariable(page, '--paper-edge')).toBe('#0c1014');
    expect(await backdrop(page)).toMatch(/radial-gradient\(.*rgb\(32, 48, 64\).*rgb\(12, 16, 20\)/);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(12, 16, 20)');

    await page.reload();
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#203040');
    await expect.poll(() => rootVariable(page, '--paper-edge')).toBe('#0c1014');

    await page.getByRole('button', { name: 'Background color' }).click();
    await page.getByRole('button', { name: 'Reset colors' }).click();
    await expect.poll(() => rootVariable(page, '--paper')).toBe(original[0]);
    await expect.poll(() => rootVariable(page, '--paper-edge')).toBe(original[1]);
  });

  /**
   * Steps:
   * 1. Choose a pale lilac center (#e7e5f0) and a deep navy edge (#0a123b).
   * 2. Check the body text and the muted lede follow the edge: light, and at least 4.5:1 on it.
   * 3. Check the company box text follows the center the boxes are painted with: dark, and at
   *    least 4.5:1 on it.
   */
  test('page text follows the edge and box text follows the center', async ({ page }) => {
    await chooseColor(page, 'center', 'e7e5f0');
    await chooseColor(page, 'edge', '0a123b');
    await expect.poll(() => rootVariable(page, '--paper-edge')).toBe('#0a123b');

    for (const selector of ['body', '.lede']) {
      expect(await contrastOn(page, selector, '--paper-edge'), selector).toBeGreaterThanOrEqual(
        4.5,
      );
    }
    for (const selector of ['.employer-name', '.employer-summary']) {
      expect(await contrastOn(page, selector, '--paper'), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  /**
   * Steps:
   * 1. Open the background panel, wait for it to finish opening, and drag across the picture
   *    from its top middle to a point a quarter across and three quarters down.
   * 2. Check the slider reports the new center, `--glow-x` and `--glow-y` on <html> follow it,
   *    and the backdrop's gradient is now drawn around that point.
   * 3. Reload and check the center stayed (it is saved in localStorage).
   */
  test('the glow center follows a drag and is remembered', async ({ page }) => {
    await openBackgroundPanel(page);
    const pad = page.getByRole('slider', { name: 'Glow center' });
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4, box.y + (box.height * 3) / 4, { steps: 5 });
    await page.mouse.up();

    await expect(pad).toHaveAttribute('aria-valuetext', '25% across, 75% down');
    await expect.poll(() => rootVariable(page, '--glow-x')).toBe('25%');
    await expect.poll(() => rootVariable(page, '--glow-y')).toBe('75%');
    expect(await backdrop(page)).toMatch(/ at 25% 75%/);

    await page.reload();
    await expect.poll(() => rootVariable(page, '--glow-x')).toBe('25%');
  });

  /**
   * Steps:
   * 1. Open the background panel, focus the glow center and press Down twice and Shift+Right
   *    once.
   * 2. Check it moved two steps down and ten steps right (2% each).
   */
  test('the glow center moves with the arrow keys', async ({ page }) => {
    await page.getByRole('button', { name: 'Background color' }).click();
    const pad = page.getByRole('slider', { name: 'Glow center' });
    await pad.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(pad).toHaveAttribute('aria-valuetext', '30% across, 34% down');
  });

  /**
   * Steps:
   * 1. Open the background panel and set the Radius slider to 150%.
   * 2. Check it shows 150%, `--glow-size` on <html> is 1.5, and the backdrop's gradient is
   *    half as big again (165% by 120% of the window, from 110% by 80%).
   * 3. Press the reset icon and check the radius is back to its default, 80%.
   */
  test('the radius slider sizes the glow', async ({ page }) => {
    await page.getByRole('button', { name: 'Background color' }).click();
    const radius = page.getByRole('slider', { name: 'Radius' });
    await expect(radius).toHaveValue('80');
    await radius.fill('150');

    await expect(page.getByRole('dialog', { name: 'Background color' })).toContainText('150%');
    await expect.poll(() => rootVariable(page, '--glow-size')).toBe('1.5');
    expect(await backdrop(page)).toMatch(/165% 120%/);

    await page.getByRole('button', { name: 'Reset colors' }).click();
    await expect(radius).toHaveValue('80');
  });

  /**
   * Steps:
   * 1. Ask for reduced motion, so the boxes are painted without scrolling to them, and check the
   *    header has no company box picker.
   * 2. Choose #fdf2e9 as the background center color through the hex field.
   * 3. Check the first and last company boxes on the timeline now have that background.
   */
  test('the company boxes follow the background center color', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.getByRole('button', { name: 'Company box color' })).toHaveCount(0);
    await chooseColor(page, 'center', 'fdf2e9');
    const boxes = page.locator('.employer-card');
    await expect(boxes.first()).toHaveCSS('background-color', 'rgb(253, 242, 233)');
    await expect(boxes.last()).toHaveCSS('background-color', 'rgb(253, 242, 233)');
  });

  /**
   * Steps:
   * 1. Choose a near-black background center, #101010, through the hex field.
   * 2. Check the edge kept its own color (picking one end never moves the other), and the body
   *    text, which follows the edge, is still readable on it: at least 4.5:1.
   * 3. Check the company boxes, which take the center color, turned to light text.
   */
  test('a dark center leaves the edge alone and keeps the boxes readable', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await chooseColor(page, 'center', '101010');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#101010');
    expect(await rootVariable(page, '--paper-edge')).toBe('#e4eaf2');

    expect(await contrastOn(page, 'body', '--paper-edge')).toBeGreaterThanOrEqual(4.5);
    const box = await contrastOf(page, '.employer-summary', '.employer-card');
    expect(box).toBeGreaterThanOrEqual(4.5);
  });

  /**
   * Steps:
   * 1. Start in light mode, check the "Dark mode" switch sits left of the color pickers, then
   *    switch it on and check it reports itself as on.
   * 2. Check the backdrop is the dark palette's (#264d73 at the center, #11273b at the edge).
   *    Check the company box text reads on the navy center and the page text on the darker
   *    edge, each at least 4.5:1.
   * 3. Reload and check dark mode stayed.
   * 4. Press it again and check the light palette's backdrop (#ffffff to #e4eaf2) is back.
   */
  test('the dark mode toggle switches palettes and is remembered', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    const toggle = page.getByRole('switch', { name: 'Dark mode' });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    const [switchBox, pickerBox] = await Promise.all([
      toggle.boundingBox(),
      page.getByRole('button', { name: 'Background color' }).boundingBox(),
    ]);
    expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(pickerBox!.x);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#264d73');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(17, 39, 59)');

    expect(await contrastOn(page, '.employer-summary', '--paper')).toBeGreaterThanOrEqual(4.5);
    expect(await contrastOn(page, 'body', '--paper-edge')).toBeGreaterThanOrEqual(4.5);

    await page.reload();
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#264d73');
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    // The built stylesheet may shorten #ffffff to #fff, so read the resolved gradient instead.
    await expect.poll(() => backdrop(page)).toMatch(/^radial-gradient\(.*rgb\(255, 255, 255\)/);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(228, 234, 242)');
  });

  /**
   * Steps:
   * 1. In light mode, pick a pale blue center, #dbeafe.
   * 2. Switch to dark mode and check the edge is now a dark blue (bluest channel highest, and
   *    light text on it): the ends swap as they flip, so the center stays the brighter end.
   * 3. Switch back and check the original pale blue center returned exactly.
   */
  test('the toggle keeps a picked color, as its dark counterpart at the other end', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await chooseColor(page, 'center', 'dbeafe');
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#dbeafe');
    await page.keyboard.press('Escape');

    await page.getByRole('switch', { name: 'Dark mode' }).click();
    const dark = await rootVariable(page, '--paper-edge');
    expect(dark).not.toBe('#11273b');
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(dark.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
    expect(await contrastOn(page, 'body', '--paper-edge')).toBeGreaterThanOrEqual(4.5);
    expect(await backdrop(page)).toMatch(/^radial-gradient/);

    await page.getByRole('switch', { name: 'Dark mode' }).click();
    await expect.poll(() => rootVariable(page, '--paper')).toBe('#dbeafe');
  });
});

/**
 * The WCAG contrast between an element's text color and a background color, both read
 * from the rendered page.
 *
 * @param text - Selector for the element whose text color counts.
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

/**
 * The WCAG contrast between an element's text color and a color variable on <html>, such as
 * one end of the backdrop's gradient.
 *
 * @param text - Selector for the element whose text color counts.
 * @param variable - The variable holding the background color, as a hex value.
 */
function contrastOn(page: Page, text: string, variable: string) {
  return page.evaluate(
    ([textSelector, name]) => {
      const lum = (rgb: number[]) => {
        const [r = 0, g = 0, b = 0] = rgb.map((c) => {
          const s = c / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const fg = (getComputedStyle(document.querySelector(textSelector)!).color.match(/\d+/g) ?? [])
        .slice(0, 3)
        .map(Number);
      const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const bg = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    },
    [text, variable] as const,
  );
}
