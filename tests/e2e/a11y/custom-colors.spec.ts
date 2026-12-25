/**
 * Accessibility with colors a visitor picked: whatever backdrop gradient (center and edge)
 * is chosen in the header (the company boxes take the center color), axe must find no color contrast failures
 * (or any other serious or critical violation), because the text colors adjust to keep 4.5:1.
 * The page text follows the edge color and the company box text follows the center color the
 * boxes are painted with. Axe measures text against the page color behind the gradient layer
 * (the edge), so each test also checks the body text against the edge and, on the home page,
 * the box text against the center.
 *
 * The colors are saved in localStorage before the page loads, the same way the pickers save
 * them, so each test starts on its colors without driving the picker.
 *
 * Variations: each pair below runs on the home page in light and dark mode (set with the
 * header toggle's saved choice) and on /contact in light mode, in all five functional
 * projects. The pairs cover the extremes (black and white), mid gray on mid gray (the hardest
 * case: neither light nor dark text is far from it), saturated primaries and a dark/light mix.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

const pairs = [
  { background: '#000000', edge: '#1a1a1a' },
  { background: '#ffffff', edge: '#d0d0d0' },
  { background: '#777777', edge: '#777777' },
  { background: '#ff0000', edge: '#ff6060' },
  { background: '#1e3a8a', edge: '#0b1020' },
  { background: '#fef08a', edge: '#f3c64a' },
] as const;

/** Home in both modes; /contact in light mode only, to keep the run short. */
const runs = [
  { name: 'home', path: '/', theme: 'light' },
  { name: 'home', path: '/', theme: 'dark' },
  { name: 'contact', path: '/contact', theme: 'light' },
] as const;

const blocking = new Set(['serious', 'critical']);

/**
 * Saves the mode and the colors for that mode where the toggle and pickers keep them,
 * before any page script runs.
 */
async function savePicks(page: Page, theme: string, background: string, edge: string) {
  await page.addInitScript(
    ([mode, bg, end]) => {
      localStorage.setItem('portfolio:theme', mode);
      localStorage.setItem(`portfolio:color:background:${mode}`, bg);
      localStorage.setItem(`portfolio:color:background-edge:${mode}`, end);
    },
    [theme, background, edge] as const,
  );
}

/**
 * The contrast of an element's text with a color variable on <html>.
 *
 * @param text - Selector for the element whose text color counts.
 * @param variable - The variable holding the background color, as a hex value.
 */
function contrastOn(page: Page, text: string, variable: string) {
  return page.evaluate(
    ([selector, name]) => {
      const lum = (rgb: number[]) => {
        const [r = 0, g = 0, b = 0] = rgb.map((c) => {
          const s = c / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const hex = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const bg = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      const fg = (getComputedStyle(document.querySelector(selector)!).color.match(/\d+/g) ?? [])
        .slice(0, 3)
        .map(Number);
      const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    },
    [text, variable] as const,
  );
}

test.describe('accessibility with picked colors', () => {
  for (const { background, edge } of pairs) {
    for (const sitePage of runs) {
      /**
       * Steps (once per color pair, page and mode):
       * 1. Save the mode and its backdrop colors in localStorage, turn on reduced
       *    motion, open the page.
       * 2. Wait until the page has applied the backdrop (`--paper-edge` on <html>).
       * 3. Check the body text reaches 4.5:1 on the edge color and, on the home page, the box
       *    text on the center color; wait for the color transitions to finish.
       * 4. Run axe and check there are no serious or critical violations.
       */
      test(`${sitePage.name} in ${sitePage.theme} mode on ${background} to ${edge} has no contrast failures`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await savePicks(page, sitePage.theme, background, edge);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.style.getPropertyValue('--paper-edge')),
          )
          .toBe(edge);
        expect(await contrastOn(page, 'body', '--paper-edge')).toBeGreaterThanOrEqual(4.5);
        if (sitePage.name === 'home') {
          expect(await contrastOn(page, '.employer-summary', '--paper')).toBeGreaterThanOrEqual(
            4.5,
          );
        }
        // The new text colors fade in (buttons have a short color transition): let them
        // finish, or axe can read a color half way.
        await page.waitForFunction(() => document.getAnimations().length === 0);

        const results = await makeAxeBuilder().analyze();
        const violations = results.violations
          .filter((violation) => blocking.has(violation.impact ?? ''))
          .map((violation) => ({
            id: violation.id,
            targets: violation.nodes.map((node) => node.target.join(' ')),
          }));
        expect(violations).toEqual([]);
      });
    }
  }

  /**
   * Ends far apart, one light and one dark. No single text color reads on both, so the page
   * text cannot pass everywhere, but the company boxes are painted with the center color and
   * must read on it: their text follows the center alone. Regression: with a pale center and a
   * deep edge, the box text stayed white until the center was almost pure white.
   */
  const splitPairs = [
    { background: '#e7e5f0', edge: '#0a123b' },
    { background: '#b8c4ff', edge: '#101828' },
    { background: '#1e2a4a', edge: '#f4f6f9' },
  ] as const;

  for (const { background, edge } of splitPairs) {
    for (const theme of ['light', 'dark'] as const) {
      /**
       * Steps (once per pair and mode):
       * 1. Save the mode and its center and edge colors, turn on reduced motion, open the home
       *    page and wait for the colors and their fades to settle.
       * 2. Run axe on the company boxes only and check there are no contrast failures.
       */
      test(`company boxes on a ${background} center with a ${edge} edge in ${theme} mode have no contrast failures`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await savePicks(page, theme, background, edge);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/');
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.style.getPropertyValue('--paper-edge')),
          )
          .toBe(edge);
        await page.waitForFunction(() => document.getAnimations().length === 0);

        const results = await makeAxeBuilder()
          .include('.employer-card')
          .withRules(['color-contrast'])
          .analyze();
        expect(results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')))).toEqual(
          [],
        );
      });
    }
  }

  /**
   * Steps (once per pair):
   * 1. Save a pale center and a deep edge (and the reverse) in light mode, open the home page
   *    and open the background panel.
   * 2. Run axe on the open panel and check there are no contrast failures: its hex fields and
   *    labels must read whatever the backdrop colors are. Regression: the hex fields were
   *    painted with the center color but used the page's text color, which follows the edge.
   */
  for (const { background, edge } of splitPairs) {
    test(`the background panel on a ${background} center with a ${edge} edge has no contrast failures`, async ({
      page,
      makeAxeBuilder,
    }) => {
      await savePicks(page, 'light', background, edge);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await page.waitForFunction(() => customElements.get('hex-input') !== undefined);
      await page.getByRole('button', { name: 'Background color' }).click();
      await expect(
        page.getByRole('textbox', { name: 'Background edge color, hex value' }),
      ).toHaveValue(edge);
      await page.waitForFunction(() => document.getAnimations().length === 0);

      const results = await makeAxeBuilder()
        .include('.color-panel')
        .withRules(['color-contrast'])
        .analyze();
      expect(results.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')))).toEqual([]);
    });
  }
});
