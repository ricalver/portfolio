/**
 * The scroll reveal: blocks wait below the fold, stand up when scrolled to, take their time
 * from `--reveal-duration`, and stay put with reduced motion or without JavaScript.
 *
 * @packageDocumentation
 */

import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// The scroll reveal: each [data-reveal] block lies back and stands up as it scrolls into view,
// and lies down again when the visitor scrolls back up past it.
// These tests check behaviour a visitor would notice, through classes and computed styles,
// because the animation itself is a CSS transition.

/** The last project on the home page: always far below the fold. */
function lastProject(page: Page) {
  return page.getByRole('region', { name: 'Projects' }).getByRole('listitem').last();
}

/** Converts a CSS time such as "200ms", ".2s" or "0.2s" to milliseconds. */
function toMs(value: string) {
  const text = value.trim();
  return text.endsWith('ms') ? Number(text.slice(0, -2)) : Number(text.slice(0, -1)) * 1000;
}

function opacity(locator: Locator) {
  return locator.evaluate((element) => Number(getComputedStyle(element).opacity));
}

test.describe('scroll reveal', () => {
  test('a block below the fold waits, then stands up when scrolled to', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const block = lastProject(page);

    await expect(block).not.toHaveClass(/is-revealed/);
    expect(await opacity(block)).toBe(0);

    await block.scrollIntoViewIfNeeded();
    await expect(block).toHaveClass(/is-revealed/);
    await expect.poll(() => opacity(block)).toBe(1);
  });

  test('scrolling back up lays a block down again', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const block = lastProject(page);
    await block.scrollIntoViewIfNeeded();
    await expect(block).toHaveClass(/is-revealed/);

    // Back to the top: the block is now below the viewport.
    await page.getByRole('heading', { level: 1 }).scrollIntoViewIfNeeded();
    await expect(block).not.toHaveClass(/is-revealed/);
    await expect.poll(() => opacity(block)).toBe(0);
  });

  test('scrolling on down past a block leaves it standing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const heading = page.getByRole('heading', { level: 2, name: 'How I work' });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toHaveClass(/is-revealed/);

    // Down to the footer: the heading is now above the viewport.
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await expect(heading).toHaveClass(/is-revealed/);
  });

  test('the duration comes from the --reveal-duration variable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const block = lastProject(page);

    // The CSS minifier may rewrite 200ms as .2s, so compare milliseconds, not strings.
    const variable = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--reveal-duration'),
    );
    const durations = await block.evaluate((element) =>
      getComputedStyle(element).transitionDuration.split(','),
    );
    expect(toMs(variable)).toBe(200);
    expect(durations.map(toMs)).toEqual([200, 200]);
  });

  test('with reduced motion every block is already in place', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    expect(await opacity(lastProject(page))).toBe(1);
  });
});

test.describe('scroll reveal without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every block is visible from the start', async ({ page }) => {
    await page.goto('/');
    expect(await opacity(lastProject(page))).toBe(1);
  });
});
