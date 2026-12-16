/**
 * Accessibility with colours a visitor picked: whatever backdrop gradient (centre and edge)
 * and company box colour are chosen in the header, axe must find no colour contrast failures
 * (or any other serious or critical violation), because the text colours adjust to keep 4.5:1.
 * Axe measures text against the page colour behind the gradient layer (the edge), so each
 * test also checks the body text against both ends of the gradient itself. Each pair keeps
 * both ends on the same side (both light or both dark): ends as far apart as pure red and
 * deep maroon leave no text colour that reads on both, which the unit tests cover.
 *
 * The colours are saved in localStorage before the page loads, the same way the pickers save
 * them, so each test starts on its colours without driving the picker.
 *
 * Variations: each pair below runs on the home page in light and dark mode (set with the
 * header toggle's saved choice) and on /contact in light mode, in all five functional
 * projects. The pairs cover the extremes (black and white), mid grey on mid grey (the hardest
 * case: neither light nor dark text is far from it), saturated primaries and a dark/light mix.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

const pairs = [
  { background: '#000000', edge: '#1a1a1a', card: '#ffffff' },
  { background: '#ffffff', edge: '#d0d0d0', card: '#000000' },
  { background: '#777777', edge: '#777777', card: '#777777' },
  { background: '#ff0000', edge: '#ff6060', card: '#00ff00' },
  { background: '#1e3a8a', edge: '#0b1020', card: '#fef08a' },
  { background: '#fef08a', edge: '#f3c64a', card: '#1e3a8a' },
] as const;

/** Home in both modes; /contact in light mode only, to keep the run short. */
const runs = [
  { name: 'home', path: '/', theme: 'light' },
  { name: 'home', path: '/', theme: 'dark' },
  { name: 'contact', path: '/contact', theme: 'light' },
] as const;

const blocking = new Set(['serious', 'critical']);

/**
 * Saves the mode and the colours for that mode where the toggle and pickers keep them,
 * before any page script runs.
 */
async function savePicks(
  page: Page,
  theme: string,
  background: string,
  edge: string,
  card: string,
) {
  await page.addInitScript(
    ([mode, bg, end, box]) => {
      localStorage.setItem('portfolio:theme', mode);
      localStorage.setItem(`portfolio:color:background:${mode}`, bg);
      localStorage.setItem(`portfolio:color:background-edge:${mode}`, end);
      localStorage.setItem(`portfolio:color:card:${mode}`, box);
    },
    [theme, background, edge, card] as const,
  );
}

/** The lowest contrast of the body text with either end of the backdrop's gradient. */
function worstBackdropContrast(page: Page) {
  return page.evaluate(() => {
    const lum = (rgb: number[]) => {
      const [r = 0, g = 0, b = 0] = rgb.map((c) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const hex = (value: string) => [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16));
    const root = getComputedStyle(document.documentElement);
    const text = lum((getComputedStyle(document.body).color.match(/\d+/g) ?? []).map(Number));
    return Math.min(
      ...['--paper', '--paper-edge'].map((name) => {
        const [hi, lo] = [text, lum(hex(root.getPropertyValue(name).trim()))].sort(
          (x, y) => y - x,
        ) as [number, number];
        return (hi + 0.05) / (lo + 0.05);
      }),
    );
  });
}

test.describe('accessibility with picked colours', () => {
  for (const { background, edge, card } of pairs) {
    for (const sitePage of runs) {
      /**
       * Steps (once per colour pair, page and mode):
       * 1. Save the mode and its backdrop and box colours in localStorage, turn on reduced
       *    motion, open the page.
       * 2. Wait until the page has applied the backdrop (`--paper-edge` on <html>).
       * 3. Check the body text reaches 4.5:1 on both ends of the gradient, and wait for the
       *    colour transitions to finish.
       * 4. Run axe and check there are no serious or critical violations.
       */
      test(`${sitePage.name} in ${sitePage.theme} mode on ${background} to ${edge} with ${card} boxes has no contrast failures`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await savePicks(page, sitePage.theme, background, edge, card);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.style.getPropertyValue('--paper-edge')),
          )
          .toBe(edge);
        expect(await worstBackdropContrast(page)).toBeGreaterThanOrEqual(4.5);
        // The new text colours fade in (buttons have a short colour transition): let them
        // finish, or axe can read a colour half way.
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
});
