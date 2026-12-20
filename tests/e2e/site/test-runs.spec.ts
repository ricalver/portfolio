/**
 * The test runs page: the demo runner with its menus, and the run browser.
 *
 * The runner plays back a script on timers. Instead of waiting for it in real time, its tests
 * install Playwright's fake clock before the page loads and fast-forward it, so a run that
 * takes half a minute on screen takes a moment in the test, with no sleeps.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

/** The rows of the run browser's test list. */
const testRows = (page: Page) =>
  page.getByRole('list', { name: 'Tests', exact: true }).getByRole('listitem');

/** The button that opens a test in the list. */
const testButton = (page: Page, title: string) =>
  testRows(page).getByRole('button', { name: title });

test.describe('test run browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests');
  });

  /**
   * Steps:
   * 1. Check three runs are listed, all of develop, and the latest is picked and passed.
   * 2. Check the per-project table has a row for each browser and the API project.
   */
  test('opens on the latest run with its totals per project', async ({ page }) => {
    const runs = page.getByRole('radiogroup', { name: 'Run', exact: true }).getByRole('radio');
    await expect(runs).toHaveCount(3);
    for (const run of await runs.all()) await expect(run).toHaveAccessibleName(/develop at/);
    await expect(page.getByRole('radio', { name: /Run 2481/ })).toBeChecked();
    await expect(page.getByText(/All \d+ passed$/)).toBeVisible();

    const table = page.getByRole('table', { name: 'Results by browser project' });
    for (const project of ['Chromium', 'Firefox', 'WebKit', 'Pixel 7', 'iPhone 15', 'API']) {
      await expect(table.getByRole('rowheader', { name: project, exact: true })).toBeVisible();
    }
  });

  /**
   * Steps:
   * 1. Pick the failing run.
   * 2. Check the verdict counts two failures and the failed test is listed first, already open.
   * 3. Check it shows why it failed in WebKit.
   */
  test('a failing run lists its failure first, open, with the error', async ({ page }) => {
    await page.getByRole('radio', { name: /Run 2476/ }).click();
    await expect(page.getByText(/\b2 failed$/)).toBeVisible();

    const first = testRows(page).first();
    await expect(first).toContainText('a valid message is accepted and the form resets');
    await expect(first.getByRole('heading', { name: 'Why it failed in WebKit' })).toBeVisible();
    await expect(first.getByText(/toHaveValue\(expected\) failed/).first()).toBeVisible();
  });

  /**
   * Steps:
   * 1. Search for one test and check its code is not shown yet.
   * 2. Click the test and check its Playwright code shows, steps comment included.
   * 3. Click it again and check the code is gone.
   */
  test('clicking a test shows its Playwright code', async ({ page }) => {
    const title = 'Copy link puts the site address on the clipboard';
    const code = page.getByRole('region', { name: `Code of ${title}` });
    await page.getByRole('searchbox', { name: 'Search tests' }).fill('Copy link puts');
    await expect(code).toHaveCount(0);

    await testButton(page, title).click();
    await expect(code).toContainText(`test('${title}'`);
    await expect(code).toContainText('* Steps:');
    await expect(code).toContainText('await expect(');

    await testButton(page, title).click();
    await expect(code).toHaveCount(0);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    /**
     * Steps (once per color scheme):
     * 1. Set the color scheme, then load the page in it, so no color is mid-transition.
     * 2. Open a test and wait for its code.
     * 3. Scroll to the top, run axe and check there are no violations, syntax colors included.
     */
    test(`an open test in ${colorScheme} mode has no accessibility violations`, async ({
      page,
      makeAxeBuilder,
    }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.reload();
      await page.getByRole('radio', { name: /Run 2476/ }).click();
      await expect(page.getByRole('region', { name: /^Code of/ })).toBeVisible();
      // From the top, so the sticky header does not happen to cover half of a button.
      await page.evaluate(() => window.scrollTo(0, 0));
      expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
    });
  }

  /**
   * Steps:
   * 1. Pick the failing run and show failed tests only, then narrow to Chromium.
   * 2. Check one test matches, then none, and the empty message shows.
   * 3. Search for `@smoke` across all projects and check every listed test is a smoke test.
   */
  test('filters by status, project and search words', async ({ page }) => {
    await page.getByRole('radio', { name: /Run 2476/ }).click();
    const count = page.getByRole('status').filter({ hasText: /match/ });
    const pickProject = async (name: string) => {
      await page.getByRole('combobox', { name: 'Project' }).click();
      await page.getByRole('option', { name, exact: true }).click();
    };

    await page.getByRole('radio', { name: 'Failed', exact: true }).click();
    await expect(count).toHaveText('1 test matches.');

    await pickProject('Chromium');
    await expect(count).toHaveText('0 tests match.');
    await expect(page.getByText(/^No tests match/)).toBeVisible();

    await page.getByRole('radio', { name: 'All', exact: true }).click();
    await pickProject('All projects');
    await page.getByRole('searchbox', { name: 'Search tests' }).fill('@smoke');
    await expect(count).toHaveText(/^\d+ tests match\.$/);
    for (const row of await testRows(page).all()) {
      await expect(row).toContainText('@smoke');
    }
  });

  /**
   * Steps:
   * 1. Check the list stops at 20 tests with a "Show 20 more" button.
   * 2. Press it and check 40 tests are listed.
   */
  test('shows more tests on request', async ({ page }) => {
    await expect(testRows(page)).toHaveCount(20);
    await page.getByRole('button', { name: 'Show 20 more' }).click();
    await expect(testRows(page)).toHaveCount(40);
  });
});

test.describe('run history', () => {
  /**
   * Steps:
   * 1. Check both charts are drawn, with a legend for the three results.
   * 2. Focus the first chart, move to the next run with the arrow key and check its numbers show.
   * 3. Open the table and check it lists each run's date, counts and total time.
   */
  test('charts past runs and lists them as a table', async ({ page }) => {
    await page.goto('/tests');
    const history = page.getByRole('region', { name: 'Run history' });
    const results = history.getByRole('application', { name: 'Results per run' });
    await expect(history.getByRole('application', { name: 'Total time per run' })).toBeVisible();
    await expect(results).toBeVisible();
    await expect(history.getByText('✕ 2')).toBeVisible();

    await results.focus();
    await page.keyboard.press('ArrowRight');
    await expect(history.getByText(/^Run \d+ · Dec \d+, 2026/).first()).toBeVisible();

    await history.getByRole('button', { name: 'Show as a table' }).click();
    const row = history.getByRole('row', { name: /^2476/ });
    await expect(row).toContainText('Dec 18, 2026');
    await expect(row).toContainText('7 min 12 s');
  });
});

test.describe('demo test run', () => {
  test.beforeEach(async ({ page }) => {
    // The fake clock must be installed before the page's scripts start their timers.
    await page.clock.install();
    await page.goto('/tests');
  });

  /** Jumps the clock until the run ends: a second at a time, so it stops inside the wait. */
  async function playToEnd(page: Page) {
    const status = page.getByRole('region', { name: 'Run the tests' }).getByRole('status');
    await expect(async () => {
      await page.clock.fastForward(1000);
      await expect(status).toHaveText(/^Done: \d+ of \d+ passed/, { timeout: 0 });
    }).toPass({ intervals: [0] });
  }

  /**
   * Steps:
   * 1. Check the panel says it is a demo, with a few tests and Chromium picked.
   * 2. Press Run and check the button shows "Running…" and the first step is announced.
   * 3. Fast-forward to the end: check the bar is full and the next run has to wait.
   * 4. Fast-forward past the wait and check the button is ready again.
   */
  test('plays a run to the end, then waits before the next', async ({ page }) => {
    const demo = page.getByRole('region', { name: 'Run the tests' });
    await expect(demo.getByText('Demo', { exact: true })).toBeVisible();
    await expect(demo.getByRole('button', { name: 'Tests 5 tests' })).toBeVisible();
    await expect(demo.getByRole('button', { name: 'Browsers Chromium' })).toBeVisible();

    const run = demo.getByRole('button', { name: /^Run \d+ tests$/ });
    await run.click();
    await expect(demo.getByRole('button', { name: 'Running…' })).toBeDisabled();
    await page.clock.runFor(1000);
    await expect(demo.getByRole('status')).toHaveText(/^Queued/);

    await playToEnd(page);
    await expect(demo.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    await expect(run).toBeDisabled();
    await expect(demo.getByText(/^Next run in \d+ s$/)).toBeVisible();

    await page.clock.fastForward(10_000);
    await expect(run).toBeEnabled();
  });

  /**
   * Steps:
   * 1. In the Tests tree, untick the site folder, search for "share" and pick that file.
   * 2. In the Browsers menu, swap Chromium for Firefox and WebKit.
   * 3. Run, and check the run browser switches to "Your run 1" with those tests and browsers,
   *    and the oldest run is dropped.
   */
  test('runs the picked tests in the picked browsers and shows that run', async ({ page }) => {
    await page.getByRole('button', { name: /^Tests/ }).click();
    const menu = page.getByRole('dialog', { name: 'Pick tests' });
    const site = menu.getByRole('checkbox', { name: /^site/ });
    await expect(site).toHaveAttribute('aria-checked', 'mixed');
    await site.click();
    await site.click();
    await expect(site).not.toBeChecked();
    await menu.getByRole('searchbox', { name: 'Find tests' }).fill('share.spec');
    // The folder, the file and its three tests.
    await expect(menu.getByRole('checkbox')).toHaveCount(5);
    const share = menu.getByRole('checkbox', { name: /^share\.spec\.ts/ });
    await share.click();
    await expect(share).toBeChecked();
    await page.keyboard.press('Escape');
    // Focus goes back to the menu's button once it has faded out, which closes any other menu.
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tests 3 tests' })).toBeVisible();

    await page.getByRole('button', { name: /^Browsers/ }).click();
    for (const name of ['Chromium', 'Firefox', 'WebKit']) {
      await page.getByRole('checkbox', { name }).click();
    }
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Run 6 tests' }).click();
    await playToEnd(page);

    await expect(page.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /Run 2469/ })).toHaveCount(0);
    // The clipboard test only runs in Chromium, so two of the six results are skipped.
    await expect(page.getByText(/All 4 passed$/)).toBeVisible();
    await expect(testRows(page)).toHaveCount(3);
    const table = page.getByRole('table', { name: 'Results by browser project' });
    await expect(table.getByRole('rowheader')).toHaveText(['Firefox', 'WebKit']);
  });

  /**
   * Steps:
   * 1. Untick the only picked browser.
   * 2. Check the Run button is off and the page says what is missing.
   */
  test('explains why there is nothing to run', async ({ page }) => {
    await page.getByRole('button', { name: /^Browsers/ }).click();
    await page.getByRole('checkbox', { name: 'Chromium' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Run 0 tests' })).toBeDisabled();
    await expect(page.getByText(/^Nothing to run: pick at least one test/)).toBeVisible();
  });
});
