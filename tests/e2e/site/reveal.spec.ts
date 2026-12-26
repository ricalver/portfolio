/**
 * The scroll-linked reveal: each `[data-reveal]` block lies back, hinged at its bottom edge,
 * and stands up as it scrolls into view. It is upright once its bottom edge has entered.
 * On small screens a job's bullet list is upright once its top edge is 85% of the way down the
 * window, and starts at 0.3 opacity instead of hidden. A company box is upright together with its
 * first role. Its angle follows the
 * scroll position, so it holds when scrolling stops and lies back down when scrolling reverses.
 *
 * How these tests see the animation: there is no timed animation to catch. The script sets
 * `--reveal-progress` (0 to 1) on each block, and the CSS turns it into both the tilt and the
 * opacity. So a test scrolls to an exact position and reads the block's computed opacity,
 * which is what a visitor sees, and works back to the share of the rise (see `risen`).
 *
 * Scrolling is done with `window.scrollTo`, set to `instant`, so each step lands on an exact
 * position instead of easing there with the page's smooth scrolling. The lines sit at a
 * percentage of the window height, which can fall between whole pixels, so checks at a line
 * use `toBeCloseTo` (within 0.005) rather than an exact value.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation). Motion settings and JavaScript are set per test.
 *
 * @packageDocumentation
 */

import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

/** The last project shown on the home page before "More Projects": far below the fold. */
function lastProject(page: Page) {
  return page.getByRole('listitem').filter({
    has: page.getByRole('heading', { level: 3, name: 'DOA CI/CD Smoke Test' }),
  });
}

/** The StackPath "QA Automation Engineer" role, a tall block in the middle of the page. */
function stackPathRole(page: Page) {
  return page.getByRole('article').filter({
    has: page.getByRole('heading', { level: 4, name: 'QA Automation Engineer', exact: true }),
  });
}

function opacity(locator: Locator) {
  return locator.evaluate((element) => Number(getComputedStyle(element).opacity));
}

/** How far the block has risen, 0 to 1: its opacity, less what it starts with. */
function risen(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    const least = Number(style.getPropertyValue('--reveal-opacity'));
    return (Number(style.opacity) - least) / (1 - least);
  });
}

/**
 * Scrolls so the block is `share` of the way through its rise: 0 puts its top edge on the
 * start line (`--reveal-start`), 1 puts its bottom edge (its top edge on
 * small screens, see `--reveal-end-edge`) on the end line (`--reveal-end`).
 * Mirrors the site's own formula, including the cap for blocks too tall to fit. Uses layout
 * offsets, which ignore the block's tilt.
 */
async function enter(block: Locator, share: number) {
  await block.evaluate((element, by) => {
    const target = element as HTMLElement;
    let top = 0;
    for (let node: HTMLElement | null = target; node;) {
      top += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    const style = getComputedStyle(element);
    const line = (name: string) => (parseFloat(style.getPropertyValue(name)) / 100) * innerHeight;
    const rise =
      style.getPropertyValue('--reveal-end-edge').trim() === 'top' ? 0 : target.offsetHeight;
    const startY = line('--reveal-start');
    const endY = line('--reveal-end');
    const distance = Math.min(startY - endY + rise, startY);
    window.scrollTo({ top: top - startY + distance * by, behavior: 'instant' });
  }, share);
}

/** The first company box on the timeline (StackPath). */
function firstCompanyBox(page: Page) {
  return page.locator('.employer-card').first();
}

/** Resolves after the browser has drawn two more frames, so any pending update has run. */
async function nextFrames(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test.describe('scroll reveal', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
  });

  /**
   * Steps:
   * 1. Open the home page at the top.
   * 2. Check the last project, far below the fold, is lying flat, as faint as it gets.
   */
  test('a block below the fold starts lying flat', async ({ page }) => {
    expect(await risen(lastProject(page))).toBe(0);
  });

  /**
   * Steps (on the StackPath role):
   * 1. Scroll so the block is a quarter of the way in; check it is a quarter of the way up.
   * 2. Half way in; check it is half way up.
   * 3. All the way in (its bottom edge at the bottom of the viewport); check it is upright.
   */
  test('a block rises in step with the scroll', async ({ page }) => {
    const block = stackPathRole(page);
    for (const share of [0.25, 0.5, 1]) {
      await test.step(`${share * 100}% in`, async () => {
        await enter(block, share);
        await expect.poll(() => risen(block)).toBeCloseTo(share, 1);
      });
    }
  });

  /**
   * Steps:
   * 1. Open the home page at the top, with the blocks below the fold lying back.
   * 2. Check the page is no wider than the window, so it cannot scroll sideways.
   *
   * Regression: WebKit counted the tilted blocks' projected size as page width, and the
   * iPhone page could be dragged sideways by 200px.
   */
  test('tilted blocks never make the page scroll sideways', async ({ page }) => {
    for (const top of [0, 2000]) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
      await nextFrames(page);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  });

  /**
   * Steps (on the first company box, StackPath):
   * 1. Scroll its first role half way in; check the box has started to rise and is not upright.
   * 2. Check the tilted box does not make the page wider than the window.
   * 3. Scroll the role to just short of upright; check the box is not upright yet either.
   * 4. Scroll the role all the way in and check the box is upright with it.
   */
  test('a company box stands up together with its first role', async ({ page }) => {
    const box = firstCompanyBox(page);
    const role = box.getByRole('article').first();
    const progress = () =>
      box.evaluate((element) =>
        Number(getComputedStyle(element).getPropertyValue('--reveal-progress')),
      );

    await enter(role, 0.5);
    await expect.poll(() => risen(role)).toBeCloseTo(0.5, 1);
    expect(await progress()).toBeGreaterThan(0.4);
    expect(await progress()).toBeLessThan(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    await enter(role, 0.95);
    await expect.poll(() => risen(role)).toBeCloseTo(0.95, 1);
    expect(await progress()).toBeLessThan(1);

    await enter(role, 1);
    await expect.poll(progress).toBeCloseTo(1, 2);
    await expect.poll(() => risen(role)).toBeCloseTo(1, 2);
  });

  /**
   * Steps:
   * 1. Scroll the StackPath role half way in and check it is half way up.
   * 2. Do nothing for two frames.
   * 3. Check it is still half way up: with no scrolling, nothing moves.
   *
   * Regression: WebKit's scroll anchoring took the company box rising around the role for a
   * layout shift and moved the page by 82px.
   */
  test('a block holds its angle when scrolling stops part way', async ({ page }) => {
    const block = stackPathRole(page);
    await enter(block, 0.5);
    await expect.poll(() => risen(block)).toBeCloseTo(0.5, 1);

    await nextFrames(page);
    expect(await risen(block)).toBeCloseTo(0.5, 1);
  });

  /**
   * Steps:
   * 1. Scroll the StackPath role all the way in and check it is upright.
   * 2. Scroll back up until it is half way in; check it has lain half way back down.
   * 3. Scroll up until its top edge is at the bottom of the viewport; check it is flat again.
   */
  test('scrolling back up lays a block down in step', async ({ page }) => {
    const block = stackPathRole(page);
    await enter(block, 1);
    await expect.poll(() => risen(block)).toBeCloseTo(1, 2);

    await test.step('back to half way', async () => {
      await enter(block, 0.5);
      await expect.poll(() => risen(block)).toBeCloseTo(0.5, 1);
    });
    await test.step('back to the bottom edge', async () => {
      await enter(block, 0);
      await expect.poll(() => risen(block)).toBeCloseTo(0, 2);
    });
  });

  /**
   * Steps:
   * 1. Move the lines up with a style tag: start at 90% down the window, end at 70%.
   * 2. Put the StackPath role's top edge on the 90% line; check it is still flat.
   * 3. Put its bottom edge on the 70% line; check it is upright.
   *
   * Proves the two variables really move where the animation starts and stops.
   */
  test('--reveal-start and --reveal-end move where it starts and stops', async ({ page }) => {
    await page.addStyleTag({
      content:
        ':root, .role { --reveal-start: 90%; --reveal-end: 70%; --reveal-end-edge: bottom; }',
    });
    const block = stackPathRole(page);
    const linePosition = (fraction: number, edge: 'top' | 'bottom') =>
      block.evaluate(
        (element, [at, which]) => {
          const target = element as HTMLElement;
          let top = 0;
          for (let node: HTMLElement | null = target; node;) {
            top += node.offsetTop;
            node = node.offsetParent as HTMLElement | null;
          }
          const edgeY = which === 'top' ? top : top + target.offsetHeight;
          window.scrollTo({ top: edgeY - innerHeight * Number(at), behavior: 'instant' });
        },
        [fraction, edge] as const,
      );

    await test.step('top edge on the 90% line: still flat', async () => {
      await linePosition(0.9, 'top');
      // A line at a fraction of the window height can fall between pixels, hence close to.
      await expect.poll(() => risen(block)).toBeCloseTo(0, 2);
    });
    await test.step('bottom edge on the 70% line: upright', async () => {
      await linePosition(0.7, 'bottom');
      await expect.poll(() => risen(block)).toBeCloseTo(1, 2);
    });
  });

  /**
   * Steps (small screens only, at the site's own settings):
   * 1. Put the StackPath role's top edge at the bottom of the window; check it shows at 0.3.
   * 2. Put its top edge 85% of the way down; check it is fully opaque and has no tilt.
   *
   * The role is taller than a phone's window, so waiting for its bottom edge would leave it
   * tilted and faint while it is being read. Only these lists do this: other blocks still start
   * hidden.
   */
  test('on a small screen a bullet list is upright once its top is 85% down', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const block = stackPathRole(page);
    const topAt = (fraction: number) =>
      block.evaluate((element, at) => {
        let top = 0;
        for (let node = element as HTMLElement | null; node;) {
          top += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        window.scrollTo({ top: top - innerHeight * at, behavior: 'instant' });
      }, fraction);

    expect(await opacity(lastProject(page))).toBe(0);
    await topAt(1);
    await expect.poll(() => opacity(block)).toBeCloseTo(0.3, 1);
    await topAt(0.85);
    await expect.poll(() => opacity(block)).toBe(1);
    const tilt = await block.evaluate((element) => {
      const matrix = new DOMMatrix(getComputedStyle(element).transform);
      return Math.abs(matrix.m23);
    });
    expect(tilt).toBeCloseTo(0, 5);
  });

  /**
   * Steps:
   * 1. For every block in Experience, one at a time: scroll it all the way in, then check it
   *    is upright and on screen.
   *
   * Catches any block whose size or position keeps it from standing up.
   */
  test('every Experience block is upright once it is fully in view', async ({ page }) => {
    const blocks = page.locator('#experience [data-reveal]');
    const count = await blocks.count();
    expect(count).toBeGreaterThan(10);

    for (let index = 0; index < count; index += 1) {
      const block = blocks.nth(index);
      await test.step(`block ${index + 1} of ${count}`, async () => {
        await enter(block, 1);
        await expect.poll(() => risen(block)).toBeCloseTo(1, 2);
        await expect(block).toBeInViewport();
      });
    }
  });

  /**
   * Steps:
   * 1. Scroll the StackPath role fully into view, so it is upright.
   * 2. Scroll down to the footer, which takes the role above the viewport.
   * 3. Check it is exactly upright: blocks only lie down below the viewport.
   */
  test('scrolling on down past a block leaves it standing', async ({ page }) => {
    const block = stackPathRole(page);
    await enter(block, 1);
    await expect.poll(() => risen(block)).toBeCloseTo(1, 2);

    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await nextFrames(page);
    expect(await risen(block)).toBe(1);
  });
});

test.describe('scroll reveal in print', () => {
  /**
   * Steps:
   * 1. Open the home page at the top, with the blocks below the fold lying back.
   * 2. Switch to print and check every block, company boxes and their names included, is opaque
   *    and has no tilt.
   */
  test('every block is upright on paper', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    expect(await opacity(lastProject(page))).toBe(0);

    await page.emulateMedia({ media: 'print', reducedMotion: 'no-preference' });
    const styles = await page.locator('[data-reveal], .employer-intro').evaluateAll((elements) =>
      elements.map((element) => {
        const { opacity, transform } = getComputedStyle(element);
        return `${opacity} ${transform}`;
      }),
    );
    expect(styles.length).toBeGreaterThan(10);
    expect(new Set(styles)).toEqual(new Set(['1 none']));
  });
});

test.describe('More Projects', () => {
  /**
   * Steps:
   * 1. Check the older projects are hidden, then press "More Projects".
   * 2. Check they show without the scroll tilt, and that pressing again hides them.
   */
  test('opens and closes the older projects, which do not tilt', async ({ page }) => {
    await page.goto('/');
    const older = page.getByRole('heading', { level: 3, name: 'Member Selector' });
    const button = page.getByRole('button', { name: 'More Projects' });
    await expect(older).toBeHidden();

    await button.click();
    await expect(older).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'More projects' }).locator('[data-reveal]'),
    ).toHaveCount(0);

    await button.click();
    await expect(older).toBeHidden();
  });
});

test.describe('More Projects motion', () => {
  /**
   * Steps:
   * 1. Allow motion and stretch the animation to a minute, so it can't end before the check.
   *    Press "More Projects" and hold the animation half way.
   * 2. Check the list is partly out: its bottom edge is at the bottom of the opening and its top
   *    is still above it, under the button. So the list itself slides, and isn't just uncovered.
   */
  test('the list slides out from under the button', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.addStyleTag({ content: ':root { --more-projects-duration: 60s; }' });
    await page.getByRole('button', { name: 'More Projects' }).click();
    const list = page.getByRole('list', { name: 'More projects' });
    const edges = await list.evaluate((element) => {
      const slide = element.parentElement as HTMLElement;
      for (const animation of slide.parentElement?.getAnimations() ?? []) {
        animation.pause();
        animation.currentTime = Number(animation.effect?.getTiming().duration) / 2;
      }
      const inner = element.getBoundingClientRect();
      const opening = slide.getBoundingClientRect();
      return {
        opened: opening.height / inner.height,
        above: opening.top - inner.top,
        bottomGap: Math.abs(opening.bottom - inner.bottom),
      };
    });
    expect(edges.opened).toBeGreaterThan(0.1);
    expect(edges.opened).toBeLessThan(0.9);
    expect(edges.above).toBeGreaterThan(50);
    expect(edges.bottomGap).toBeLessThan(1);
  });
});

test.describe('scroll reveal with reduced motion', () => {
  /**
   * Steps:
   * 1. Ask for reduced motion and open the home page.
   * 2. Check the last project is fully visible without scrolling to it.
   */
  test('every block is already in place', async ({ page }) => {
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
