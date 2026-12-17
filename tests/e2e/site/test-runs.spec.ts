/**
 * The test runs page: the CI run browser and the simulated smoke test run.
 *
 * The smoke demo plays back a script on timers. Instead of waiting for it in real time, the
 * tests install Playwright's fake clock before the page loads and fast-forward it, so a run
 * that takes half a minute on screen takes a moment in the test, with no sleeps.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import { expect, test } from '../fixtures';

test.describe('test run browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests');
  });

  /**
   * Steps:
   * 1. Check the latest run is picked and its verdict says every result passed.
   * 2. Check the per-project table has a row for each browser and the API project.
   */
  test('opens on the latest run with its totals per project', async ({ page }) => {
    await expect(page.getByRole('radio', { name: /Run 2481/ })).toBeChecked();
    await expect(page.getByText(/All \d+ passed$/)).toBeVisible();

    const table = page.getByRole('table', { name: 'Results by browser project' });
    for (const project of ['Chromium', 'Firefox', 'WebKit', 'Pixel 7', 'iPhone 15', 'API']) {
      await expect(table.getByRole('rowheader', { name: project, exact: true })).toBeVisible();
    }
  });

  /**
   * Steps:
   * 1. Pick the feature branch run.
   * 2. Check the verdict counts two failures and the failed test is listed first, already open.
   * 3. Check it shows why it failed in WebKit.
   */
  test('a failing run lists its failure first, open, with the error', async ({ page }) => {
    await page.getByRole('radio', { name: /Run 2476/ }).check();
    await expect(page.getByText(/\b2 failed$/)).toBeVisible();

    const first = page.getByRole('list', { name: 'Tests' }).getByRole('listitem').first();
    await expect(first).toContainText('a valid message is accepted and the form resets');
    await expect(first.getByRole('heading', { name: 'Why it failed in WebKit' })).toBeVisible();
    await expect(first.getByText(/toHaveValue\(expected\) failed/).first()).toBeVisible();
  });

  /**
   * Steps:
   * 1. Pick the feature branch run and show failed tests only, then narrow to Chromium.
   * 2. Check one test matches, then none, and the empty message shows.
   * 3. Search for `@smoke` across all projects and check every listed test is a smoke test.
   */
  test('filters by status, project and search words', async ({ page }) => {
    await page.getByRole('radio', { name: /Run 2476/ }).check();
    const count = page.getByRole('status').filter({ hasText: /match/ });

    await page.getByRole('radio', { name: 'Failed', exact: true }).check();
    await expect(count).toHaveText('1 test matches.');

    await page.getByLabel('Project').selectOption({ label: 'Chromium' });
    await expect(count).toHaveText('0 tests match.');
    await expect(page.getByText(/^No tests match/)).toBeVisible();

    await page.getByRole('radio', { name: 'All', exact: true }).check();
    await page.getByLabel('Project').selectOption({ label: 'All projects' });
    await page.getByRole('searchbox', { name: 'Search tests' }).fill('@smoke');
    await expect(count).toHaveText(/^\d+ tests match\.$/);
    const titles = page.getByRole('list', { name: 'Tests' }).getByRole('listitem');
    for (const row of await titles.all()) {
      await expect(row).toContainText('@smoke');
    }
  });

  /**
   * Steps:
   * 1. Check the list stops at 20 tests with a "Show 20 more" button.
   * 2. Press it and check 40 tests are listed.
   */
  test('shows more tests on request', async ({ page }) => {
    const rows = page.getByRole('list', { name: 'Tests' }).getByRole('listitem');
    await expect(rows).toHaveCount(20);
    await page.getByRole('button', { name: 'Show 20 more' }).click();
    await expect(rows).toHaveCount(40);
  });
});

test.describe('smoke test demo', () => {
  test.beforeEach(async ({ page }) => {
    // The fake clock must be installed before the page's scripts start their timers.
    await page.clock.install();
    await page.goto('/tests');
  });

  /**
   * Steps:
   * 1. Check the panel says it is a demo and has not started.
   * 2. Press Run and check the button shows "Running…" and the first step is announced.
   * 3. Fast-forward a second at a time until the run ends and check every test passed, the progress bar is full and the
   *    button waits out the cooldown.
   * 4. Fast-forward past the cooldown and check the button is ready again.
   */
  test('plays a run to the end, then waits before the next', async ({ page }) => {
    const demo = page.getByRole('region', { name: 'Run the smoke tests' });
    const status = demo.getByRole('status');
    await expect(demo.getByText('Demo', { exact: true })).toBeVisible();
    await expect(status).toHaveText('Not started.');

    await demo.getByRole('button', { name: 'Run the smoke tests' }).click();
    await expect(demo.getByRole('button', { name: 'Running…' })).toBeDisabled();
    await page.clock.runFor(1000);
    await expect(status).toHaveText(/^Queued/);

    // Jump the fake clock a second at a time until the run ends, so the test stops inside the
    // cooldown that follows. fastForward fires the panel's clock check once per jump, which is
    // all it needs because it works out its state from the time. No real time is spent waiting.
    await expect(async () => {
      await page.clock.fastForward(1000);
      await expect(status).toHaveText(/^Done: (\d+) of \1 tests passed/, { timeout: 0 });
    }).toPass({ intervals: [0] });
    const progress = demo.getByRole('progressbar');
    await expect(progress).toHaveAttribute('value', (await progress.getAttribute('max')) ?? '');
    await expect(demo.getByRole('button', { name: 'Run again' })).toBeDisabled();
    await expect(demo.getByText(/^Next run in \d+ s$/)).toBeVisible();

    await page.clock.fastForward(60_000);
    await expect(demo.getByRole('button', { name: 'Run again' })).toBeEnabled();
  });
});
