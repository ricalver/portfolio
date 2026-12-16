/**
 * The scroll reveal: each `[data-reveal]` block lies back until its top edge scrolls above
 * the reveal line (`--reveal-at`), stands up over `--reveal-duration`, and lies back down at
 * the same line when the visitor scrolls up.
 *
 * How these tests see an animation: the animation is a CSS transition, and the browser lists
 * every running transition in `element.getAnimations()`. Right after a block's class flips,
 * a test asks for that list and expects a running `transform` transition. To make sure the
 * check never races the end of the transition, the tests that look for one slow it down to
 * 10 seconds first (the `slowDown` helper); the real duration is checked separately.
 *
 * Scrolling is done with `window.scrollTo` and `window.scrollBy`, set to `instant`, so each
 * step lands on an exact position instead of easing there with the page's smooth scrolling.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation). Motion settings and JavaScript are set per test.
 *
 * @packageDocumentation
 */

import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures';

/** The last project on the home page: always far below the fold. */
function lastProject(page: Page) {
  return page.getByRole('region', { name: 'Projects' }).getByRole('listitem').last();
}

/** The StackPath "QA Automation Engineer" role, a tall block that once never animated. */
function stackPathRole(page: Page) {
  return page.getByRole('article').filter({
    has: page.getByRole('heading', { level: 4, name: 'QA Automation Engineer', exact: true }),
  });
}

/** Converts a CSS time such as "1200ms", "1.2s" or ".2s" to milliseconds. */
function toMs(value: string) {
  const text = value.trim();
  return text.endsWith('ms') ? Number(text.slice(0, -2)) : Number(text.slice(0, -1)) * 1000;
}

function opacity(locator: Locator) {
  return locator.evaluate((element) => Number(getComputedStyle(element).opacity));
}

/** Stretches the reveal to 10 seconds so a test can catch it while it is still running. */
async function slowDown(page: Page) {
  await page.addStyleTag({ content: ':root { --reveal-duration: 10s; }' });
}

/**
 * Scrolls so the block's top edge sits at `fraction` of the viewport height (0 is the top
 * edge, 1 the bottom). Uses layout offsets, which ignore the block's tilt.
 */
async function placeBlockTop(block: Locator, fraction: number) {
  await block.evaluate((element, at) => {
    let top = 0;
    for (let node: HTMLElement | null = element as HTMLElement; node;) {
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    window.scrollTo({ top: top - window.innerHeight * at, behavior: 'instant' });
  }, fraction);
}

/** Scrolls up or down by a share of the viewport height (negative is up). */
async function scrollByViewport(page: Page, share: number) {
  await page.evaluate((by) => {
    window.scrollBy({ top: window.innerHeight * by, behavior: 'instant' });
  }, share);
}

/** True while the block has a running CSS transition on `transform`. */
function isAnimating(block: Locator) {
  return block.evaluate((element) =>
    element
      .getAnimations()
      .some(
        (animation) =>
          animation instanceof CSSTransition &&
          animation.transitionProperty === 'transform' &&
          animation.playState === 'running',
      ),
  );
}

test.describe('scroll reveal', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  /**
   * Steps:
   * 1. Open the home page at the top and slow the reveal down.
   * 2. Check the last project, far below the fold, is lying down and invisible.
   * 3. Scroll until its top edge is 80% of the way down the viewport (above the 85% line).
   * 4. Check it is marked revealed, is on screen, and its stand-up transition is running.
   */
  test('a block below the fold waits, then stands up in view when scrolled to', async ({
    page,
  }) => {
    const block = lastProject(page);

    await test.step('open the page with a slow reveal', async () => {
      await page.goto('/');
      await slowDown(page);
    });
    await test.step('the block starts lying down', async () => {
      await expect(block).not.toHaveClass(/is-revealed/);
      expect(await opacity(block)).toBe(0);
    });
    await test.step('scroll its top just above the reveal line', async () => {
      await placeBlockTop(block, 0.8);
    });
    await test.step('it stands up while on screen', async () => {
      await expect(block).toHaveClass(/is-revealed/);
      await expect(block).toBeInViewport();
      expect(await isAnimating(block)).toBe(true);
    });
  });

  /**
   * Steps (on the StackPath role, which sits mid-page so there is room to scroll both ways):
   * 1. Open the home page.
   * 2. Scroll the block's top to the middle of the viewport and wait until it is fully standing.
   * 3. Slow the reveal down. (Not earlier: a transition reversed part way through only runs
   *    for as long as it had already run, so it could finish before the check.)
   * 4. Scroll up by 38% of the viewport: its top is now 88% down, below the line but on screen.
   * 5. Check it is no longer revealed, is still on screen, and its lay-down transition is running.
   *
   * Step 5's "still on screen" is the point: the lay-down must happen where the visitor can
   * see it, not after the block has already left the viewport.
   */
  test('scrolling up lays a block back down while it is still in view', async ({ page }) => {
    const block = stackPathRole(page);

    await test.step('open the page', async () => {
      await page.goto('/');
    });
    await test.step('scroll to the block and let it finish standing', async () => {
      await placeBlockTop(block, 0.5);
      await expect(block).toHaveClass(/is-revealed/);
      await expect.poll(() => opacity(block)).toBe(1);
    });
    await test.step('slow the reveal down', async () => {
      await slowDown(page);
    });
    await test.step('scroll up until its top is below the line', async () => {
      await scrollByViewport(page, -0.38);
    });
    await test.step('it lies down on screen', async () => {
      await expect(block).not.toHaveClass(/is-revealed/);
      await expect(block).toBeInViewport();
      expect(await isAnimating(block)).toBe(true);
    });
  });

  /**
   * Steps:
   * 1. Open the home page and slow the reveal down.
   * 2. Scroll the StackPath "QA Automation Engineer" role's top to 80% down the viewport.
   * 3. Check it stands up while on screen.
   *
   * Regression test: this block is taller than most, and the old IntersectionObserver version
   * measured the tilted, squashed box, so the block only stood once it had scrolled past.
   */
  test('a tall block stands up as soon as its top reaches the line', async ({ page }) => {
    const role = stackPathRole(page);

    await test.step('open the page with a slow reveal', async () => {
      await page.goto('/');
      await slowDown(page);
    });
    await test.step('scroll its top just above the reveal line', async () => {
      await placeBlockTop(role, 0.8);
    });
    await test.step('it stands up while on screen', async () => {
      await expect(role).toHaveClass(/is-revealed/);
      await expect(role).toBeInViewport();
      expect(await isAnimating(role)).toBe(true);
    });
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. For every block in Experience, one at a time: scroll its top to 80% down the viewport,
   *    then check it is revealed and on screen.
   *
   * Catches any block whose size or position keeps it from revealing, like the StackPath role.
   */
  test('every Experience block stands up when its top reaches the line', async ({ page }) => {
    await page.goto('/');
    const blocks = page.locator('#experience [data-reveal]');
    const count = await blocks.count();
    expect(count).toBeGreaterThan(10);

    for (let index = 0; index < count; index += 1) {
      const block = blocks.nth(index);
      await test.step(`block ${index + 1} of ${count}`, async () => {
        await placeBlockTop(block, 0.8);
        await expect(block).toHaveClass(/is-revealed/);
        await expect(block).toBeInViewport();
      });
    }
  });

  /**
   * Steps:
   * 1. Open the home page and scroll the "How I work" heading into view, so it stands.
   * 2. Scroll down to the footer, which takes the heading above the viewport.
   * 3. Check the heading is still revealed: blocks only lie down when scrolling up.
   */
  test('scrolling on down past a block leaves it standing', async ({ page }) => {
    const heading = page.getByRole('heading', { level: 2, name: 'How I work' });

    await test.step('open the page and reveal the heading', async () => {
      await page.goto('/');
      await placeBlockTop(heading, 0.5);
      await expect(heading).toHaveClass(/is-revealed/);
    });
    await test.step('scroll down to the footer', async () => {
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await expect(page.getByRole('contentinfo')).toBeInViewport();
    });
    await test.step('the heading is still standing', async () => {
      await expect(heading).toHaveClass(/is-revealed/);
    });
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. Read `--reveal-duration` from the root element.
   * 3. Read the transition durations (transform and opacity) on a block.
   * 4. Check both equal the variable, so changing the variable changes the animation.
   *
   * The minifier may rewrite 1200ms as 1.2s, so the test compares milliseconds.
   */
  test('the duration comes from the --reveal-duration variable', async ({ page }) => {
    await page.goto('/');
    const variable = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--reveal-duration'),
    );
    const durations = await lastProject(page).evaluate((element) =>
      getComputedStyle(element).transitionDuration.split(','),
    );
    expect(toMs(variable)).toBeGreaterThan(0);
    expect(durations.map(toMs)).toEqual([toMs(variable), toMs(variable)]);
  });

  /**
   * Steps:
   * 1. Ask for reduced motion and open the home page.
   * 2. Check the last project is fully visible without scrolling to it.
   */
  test('with reduced motion every block is already in place', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    expect(await opacity(lastProject(page))).toBe(1);
  });
});

test.describe('scroll reveal without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  /**
   * Steps:
   * 1. Open the home page with JavaScript turned off.
   * 2. Check the last project is fully visible: without the script, nothing is hidden.
   */
  test('every block is visible from the start', async ({ page }) => {
    await page.goto('/');
    expect(await opacity(lastProject(page))).toBe(1);
  });
});
