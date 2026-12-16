/**
 * Accessibility with colours a visitor picked: whatever background and company box colour
 * are chosen in the header, axe must find no colour contrast failures (or any other serious
 * or critical violation), because the text colours adjust to keep 4.5:1.
 *
 * The colours are saved in localStorage before the page loads, the same way the pickers save
 * them, so each test starts on its colours without driving the picker.
 *
 * Variations: each pair below runs on the home page and /contact, in all five functional
 * projects. The pairs cover the extremes (black and white), mid grey on mid grey (the hardest
 * case: neither light nor dark text is far from it), saturated primaries and a dark/light mix.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

const pairs = [
  { background: '#000000', card: '#ffffff' },
  { background: '#ffffff', card: '#000000' },
  { background: '#777777', card: '#777777' },
  { background: '#ff0000', card: '#00ff00' },
  { background: '#1e3a8a', card: '#fef08a' },
  { background: '#fef08a', card: '#1e3a8a' },
] as const;

const pages = [
  { name: 'home', path: '/' },
  { name: 'contact', path: '/contact' },
] as const;

const blocking = new Set(['serious', 'critical']);

/** Saves the colours where the pickers keep them, before any page script runs. */
async function savePicks(page: Page, background: string, card: string) {
  await page.addInitScript(
    ([bg, box]) => {
      localStorage.setItem('portfolio:color:background', bg);
      localStorage.setItem('portfolio:color:card', box);
    },
    [background, card] as const,
  );
}

test.describe('accessibility with picked colours', () => {
  for (const { background, card } of pairs) {
    for (const sitePage of pages) {
      /**
       * Steps (once per colour pair and page):
       * 1. Save the background and box colours in localStorage, turn on reduced motion, open
       *    the page.
       * 2. Wait until the page has applied the background (`--paper` on <html>).
       * 3. Run axe and check there are no serious or critical violations.
       */
      test(`${sitePage.name} on ${background} with ${card} boxes has no contrast failures`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await savePicks(page, background, card);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(sitePage.path);
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.style.getPropertyValue('--paper')),
          )
          .toBe(background);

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
