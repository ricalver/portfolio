/**
 * The test runs page: starting a run, the run history and the run browser.
 *
 * The suite's server simulates runs (`TEST_RUNS=simulate` in `playwright.config.ts`), so nothing
 * here starts a GitHub job. Tests that press Run are never tagged `@smoke`, because smoke tests
 * also run against the live site, where Run is real.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, newVisitor, test } from '@portfolio/e2e/fixtures';

/** Any run's answer from the API, as far as these tests change it. */
interface RunAnswer {
  run: {
    id: string;
    report: { tests: { id: string; title: string }[]; results: Record<string, unknown> };
  };
}

/** The rows of the run browser's test list. */
const testRows = (page: Page) =>
  page.getByRole('list', { name: 'Tests', exact: true }).getByRole('listitem');

/** The button that opens a test in the list. */
const testButton = (page: Page, title: string) =>
  testRows(page).getByRole('button', { name: title });

/** The title of the test that fails in {@link finishWithFailure}. */
const brokenTitle = 'a valid message is accepted and the form resets';

/**
 * Finishes a run in which one test failed in WebKit, on desktop and phone. Saved runs all passed, so this answers the
 * page's requests itself, with a full run's real results and that one changed.
 */
async function finishWithFailure(page: Page) {
  const latest = await page.request.get('/api/test-runs/50167777328');
  const answer = (await latest.json()) as RunAnswer;
  answer.run.id = 'broken';
  const { tests, results } = answer.run.report;
  const broken = tests.find(({ title }) => title === brokenTitle);
  const error = [
    'Error: expect(locator).toHaveValue(expected) failed',
    ...['', 'Call log:', '  - waiting for the form', '', ''],
    ...['> 40 |   await expect(name).toHaveValue(value);', '  41 | });'],
    '    at /repo/tests/e2e/contact/form.spec.ts:40:22',
  ].join('\n');
  results[broken?.id ?? ''] = {
    chromium: ['passed', 900],
    webkit: ['failed', 5900, error],
    'mobile-safari': ['failed', 5900, error],
  };
  await page.route('**/api/test-runs', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 202, json: { status: 'started', id: 'broken' } })
      : route.fallback(),
  );
  await page.route('**/api/test-runs/broken', (route) => route.fulfill({ json: answer }));
  await page.getByRole('button', { name: /^Run \d+ tests$/ }).click();
  await expect(page.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
}

/** Expands the list of runs to all of them. */
const showAllRuns = (page: Page) => page.getByRole('button', { name: /^Show all/ }).click();

/** Picks a run of the whole suite on main. */
async function pickFullRun(page: Page) {
  await showAllRuns(page);
  await page.getByRole('radio', { name: /^Run 64 / }).click();
  await expect(page.getByRole('link', { name: /^Run 64 on GitHub/ })).toBeVisible();
}

test.describe('while the runs load', () => {
  /**
   * Steps:
   * 1. Hold back the list of runs, as when GitHub is slow, and open the page.
   * 2. Check the page is there and tests can be picked and run, while the history and the results
   *    are grayed out, can't be used and say they are loading.
   * 3. Let the list through and check both sections fill in.
   */
  test('the rest of the page can be used', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/test-runs', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/tests');

    await expect(page.getByRole('button', { name: /^Run \d+ tests$/ })).toBeEnabled();
    const history = page.getByRole('region', { name: 'Run history' });
    const browser = page.getByRole('region', { name: 'Browse a CI run' });
    await expect(history.getByRole('status')).toHaveText('Loading the run history…');
    await expect(browser.getByRole('status')).toHaveText('Loading the runs…');
    await expect(history.getByRole('button', { name: 'Show as a table' })).toBeDisabled();

    release();
    await expect(history.getByRole('button', { name: 'Show as a table' })).toBeEnabled();
    const runs = browser.getByRole('radiogroup', { name: /^Run/ });
    await expect(runs.getByRole('radio', { checked: true })).toHaveCount(1);
    await expect(testRows(page).first()).toBeVisible();
    await expect(page.getByText(/^Loading the/)).toHaveCount(0);
  });
});

test.describe('test run browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests');
  });

  /**
   * Steps:
   * 1. Check the three newest runs show. Expand the list and check runs of other branches and of
   *    visitors are in it, and the first one that kept its results is picked and shown.
   * 2. Narrow the list to develop and check only its runs are left, then collapse it to three.
   * 3. Pick a full run and check the per-project table has a row for each browser and the API.
   */
  test('lists runs of every branch, and shows the one picked', async ({ page }) => {
    const runs = page.getByRole('radiogroup', { name: /^Run/ }).getByRole('radio');
    await expect(runs).toHaveCount(3);
    await showAllRuns(page);
    expect(await runs.count()).toBeGreaterThan(50);
    for (const name of [/^Visitor run 10 /, /^Run 81 .*update\/voxeo-integrations/, /^Run 68 /]) {
      await expect(runs.and(page.getByRole('radio', { name }))).toHaveCount(1);
    }
    await expect(runs.and(page.getByRole('radio', { checked: true }))).toHaveCount(1);
    await expect(page.getByText(/ (All \d+ passed|\d+ failed)$/)).toBeVisible();

    await page.getByRole('combobox', { name: 'Branch' }).click();
    await page.getByRole('option', { name: 'develop', exact: true }).click();
    await expect(runs.and(page.getByRole('radio', { name: /^Run 81 / }))).toHaveCount(0);
    for (const run of await runs.all()) await expect(run).toHaveAccessibleName(/develop at/);
    await page.getByRole('button', { name: 'Show fewer' }).click();
    await expect(runs).toHaveCount(3);

    await page.getByRole('radio', { name: /^Run 68 / }).click();
    const table = page.getByRole('table', { name: 'Results by browser project' });
    for (const project of ['Chromium', 'Firefox', 'WebKit', 'Pixel 7', 'iPhone 15', 'API']) {
      await expect(table.getByRole('rowheader', { name: project, exact: true })).toBeVisible();
    }
  });

  /**
   * Steps:
   * 1. Pick a pull request's run from before CI kept each test's result.
   * 2. Check its totals show, with why there is no more and a link to the run on GitHub.
   */
  test('a run that kept only totals says so and links to GitHub', async ({ page }) => {
    await showAllRuns(page);
    await page.getByRole('radio', { name: /^Run 81 / }).click();
    await expect(page.getByText(/^21 passed, 0 failed, 0 skipped/)).toBeVisible();
    await expect(page.getByText(/^This run kept only its totals/)).toBeVisible();
    await expect(page.getByRole('link', { name: /^Run 81 on GitHub/ })).toHaveAttribute(
      'href',
      /\/actions\/runs\/50564821941$/,
    );
  });

  /**
   * Steps:
   * 1. Finish a run in which one test failed on desktop and on phone.
   * 2. Check the verdict counts both and the failed test is listed first, closed.
   * 3. Open it and check its code comes first, then why it failed, once, naming both. The steps
   *    Playwright took are called that, and a blank line sets the file's path apart.
   */
  test('a failing run lists its failure first, with one error below the code', async ({ page }) => {
    await finishWithFailure(page);
    await expect(page.getByText(/\b2 failed$/)).toBeVisible();

    const first = testRows(page).first();
    await expect(first).toContainText(brokenTitle);
    const reason = first.getByRole('heading', { name: /^Why it failed/ });
    await expect(reason).toHaveCount(0);

    await testButton(page, brokenTitle).click();
    await expect(reason).toHaveText('Why it failed on phone and desktop');
    const code = first.getByRole('region', { name: `Code of ${brokenTitle}` });
    const [codeBox, reasonBox] = [await code.boundingBox(), await reason.boundingBox()];
    expect(reasonBox!.y).toBeGreaterThanOrEqual(codeBox!.y + codeBox!.height);

    const error = first.getByText(/toHaveValue\(expected\) failed/);
    await expect(error).toHaveCount(1);
    await expect(error).toContainText('Steps:');
    await expect(error).not.toContainText('Call log');
    expect(await error.textContent()).toContain('41 | });\n\n    at /repo/tests/');
  });

  /**
   * Steps:
   * 1. Pick a full run, search for one test and check its code is not shown yet.
   * 2. Click the test and check its Playwright code shows, steps comment included.
   * 3. Click it again and check the code is gone.
   */
  test('clicking a test shows its Playwright code', async ({ page }) => {
    const title = 'Copy link puts the site address on the clipboard';
    const code = page.getByRole('region', { name: `Code of ${title}` });
    await pickFullRun(page);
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
    test.describe(`in ${colorScheme} mode`, () => {
      // Set before the first load, so no color is mid-transition. Reloading instead can cut off the
      // code font's download, which Firefox reports as an error.
      test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } });

      /**
       * Steps (once per color scheme):
       * 1. Finish a run with a failed test, open that test and wait for its code.
       * 2. Scroll to the top, run axe and check there are no violations, syntax colors included.
       */
      test('an open test has no accessibility violations', async ({ page, makeAxeBuilder }) => {
        await finishWithFailure(page);
        await testButton(page, brokenTitle).click();
        await expect(page.getByRole('region', { name: /^Code of/ })).toBeVisible();
        // From the top, so the sticky header does not happen to cover half of a button.
        await page.evaluate(() => window.scrollTo(0, 0));
        // Proof that both settings reached the page.
        const media = await page.evaluate(
          (scheme) =>
            matchMedia(`(prefers-color-scheme: ${scheme})`).matches &&
            matchMedia('(prefers-reduced-motion: reduce)').matches,
          colorScheme,
        );
        expect(media).toBe(true);
        expect((await makeAxeBuilder().analyze()).violations).toEqual([]);
      });
    });
  }

  /**
   * Steps:
   * 1. Finish a run with one failure and show failed tests only, then narrow to Chromium.
   * 2. Check one test matches, then none, and the empty message shows.
   * 3. Search for `@smoke` across all projects and check every listed test is a smoke test.
   */
  test('filters by status, project and search words', async ({ page }) => {
    await finishWithFailure(page);
    const count = page.getByRole('status').filter({ hasText: /match/ });
    const pickProject = async (name: string) => {
      await page.getByRole('combobox', { name: 'Project' }).click();
      await page.getByRole('option', { name, exact: true }).click();
    };

    await page.getByRole('radio', { name: 'Failed', exact: true }).click();
    await expect(count).toHaveText('1 test matches, with 2 failed results.');

    await pickProject('Chromium');
    await expect(count).toHaveText(/^0 tests match/);
    await expect(page.getByText(/^No tests match/)).toBeVisible();

    await page.getByRole('radio', { name: 'All', exact: true }).click();
    await pickProject('All projects');
    await page.getByRole('searchbox', { name: 'Search tests' }).fill('@smoke');
    await expect(count).toHaveText(/^\d+ tests match\.$/);
    await expect(testRows(page).filter({ hasNotText: '@smoke' })).toHaveCount(0);
    await expect(testRows(page).filter({ hasText: '@smoke' })).not.toHaveCount(0);
  });

  /**
   * Steps:
   * 1. Pick a full run and check the list starts with 25 of its first page's 50 tests.
   * 2. Scroll down, and check the rest of the page loads and no more than that.
   */
  test('loads the rest of the first page while scrolling', async ({ page }) => {
    await pickFullRun(page);
    await expect(testRows(page)).toHaveCount(25);
    await testRows(page).last().scrollIntoViewIfNeeded();
    await expect(testRows(page)).toHaveCount(50);
    await expect(page.getByText('Loading more tests…')).toHaveCount(0);
    await expect(page.getByText('148 tests match.')).toBeVisible();
  });

  /**
   * Steps:
   * 1. Go to the next page from below the list, and check the visitor sees its first row.
   * 2. Go to the last page, and check the remaining tests show and the page has no sideways scroll.
   * 3. Show 200 rows a page, and check every test is listed after scrolling.
   */
  test('pages through the tests', async ({ page }) => {
    await pickFullRun(page);
    const above = page.getByRole('navigation', { name: 'Pages of tests', exact: true });
    const below = page.getByRole('navigation', { name: 'Pages of tests, below the list' });
    await below.getByRole('button', { name: 'Next page' }).click();
    await expect(above.getByText('51–100 of 148')).toBeInViewport();
    await expect(testRows(page).first()).toBeInViewport();
    await above.getByRole('button', { name: 'Last page' }).click();
    await expect(above.getByText('101–148 of 148')).toBeVisible();
    await expect(testRows(page)).toHaveCount(48);
    const spare = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(spare).toBeLessThanOrEqual(0);

    await above.getByRole('combobox', { name: 'Rows per page' }).click();
    await page.getByRole('option', { name: '200', exact: true }).click();
    await expect(above.getByText('1–148 of 148')).toBeVisible();
    await expect(async () => {
      await testRows(page).last().scrollIntoViewIfNeeded();
      await expect(testRows(page)).toHaveCount(148, { timeout: 250 });
    }).toPass();
  });

  test.describe('page changes', () => {
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      /**
       * Steps:
       * 1. Go to the next page with this motion setting.
       * 2. Check the list slides over, or changes at once when less motion is asked for.
       */
      test(`with reduced motion: ${reducedMotion}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion });
        await pickFullRun(page);
        const list = page.getByRole('list', { name: 'Tests', exact: true });
        const pages = page.getByRole('navigation', { name: 'Pages of tests', exact: true });
        // Counted in the page as the click is handled, so a slow machine can't miss the slide.
        const moving = await pages.getByRole('button', { name: 'Next page' }).evaluate((button) => {
          (button as HTMLButtonElement).click();
          return document
            .getAnimations()
            .filter(({ effect }) => (effect as KeyframeEffect).target?.matches('ul')).length;
        });
        expect(moving).toBe(reducedMotion === 'reduce' ? 0 : 2);
        await expect(pages.getByText('51–100 of 148')).toBeVisible();
        await expect(list).toHaveCount(1);
        await expect(list.getByRole('listitem')).toHaveCount(50);
      });
    }
  });

  /**
   * Steps:
   * 1. Show skipped tests only, in a run where every test also passed in some browser.
   * 2. Check the three tests with the run's eight skipped results are listed.
   */
  test('finds tests that only some browsers skipped', async ({ page }) => {
    await pickFullRun(page);
    await page.getByRole('radio', { name: 'Skipped', exact: true }).click();
    await expect(page.getByText('3 tests match, with 8 skipped results.')).toBeVisible();
    await expect(testRows(page)).toHaveCount(3);
  });
});

test.describe('run history', () => {
  /**
   * Steps:
   * 1. Check both charts are drawn, and the newest run's label links to GitHub.
   * 2. Focus the first chart, move to the next run with the arrow key and check its numbers show.
   * 3. Open the table and check it lists each run's date, counts and total time.
   */
  test('charts past runs and lists them as a table', async ({ page }) => {
    await page.goto('/tests');
    const history = page.getByRole('region', { name: 'Run history' });
    const results = history.getByRole('application', { name: 'Results per run' });
    await expect(history.getByRole('application', { name: 'Total time per run' })).toBeVisible();
    await expect(results).toBeVisible();
    await expect(history.getByRole('link', { name: /^(#|V)\d+/ }).last()).toBeVisible();

    await results.focus();
    await page.keyboard.press('ArrowRight');
    await expect(history.getByText(/^Run \d+ · \S+ · Dec \d+, 2026/).first()).toBeVisible();

    await history.getByRole('button', { name: 'Show as a table' }).click();
    const row = history.getByRole('row', { name: /^Run 63/ });
    await expect(row).toContainText('Dec 17, 2026');
    await expect(row).toContainText('7 min 7 s');
  });
});

test.describe('starting a run', () => {
  test.beforeEach(async ({ page }) => {
    // Each visitor waits between runs, so every test is a visitor of its own.
    await page.setExtraHTTPHeaders(newVisitor());
    await page.goto('/tests');
  });

  const runner = (page: Page) => page.getByRole('region', { name: 'Run the tests' });

  /** Waits for the simulated run, which takes about four seconds, to end. */
  const waitForEnd = (page: Page) =>
    expect(runner(page).getByRole('status')).toHaveText(/^Done: \d+ passed, 0 failed/, {
      timeout: 15_000,
    });

  test.describe('during another run', () => {
    // The browser logs the refusal itself.
    test.use({ allowedConsoleErrors: [/status of 409/] });

    /**
     * Steps:
     * 1. As another visitor, start a run. Answer this page's request as the server does while that
     *    run is going, since simulated runs never block each other.
     * 2. Press Run and check the alert, and that the other run's steps and progress show.
     * 3. Wait for the other run to end and check the alert is gone, nothing was added to this
     *    page's runs and Run works again.
     */
    test("says another test is in progress and shows that one's progress", async ({ page }) => {
      const panel = runner(page);
      const run = panel.getByRole('button', { name: /^Run \d+ tests$/ });
      await page.route('**/api/test-runs', async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        const headers = { ...route.request().headers(), ...newVisitor() };
        const response = await route.fetch({ headers });
        const { id } = (await response.json()) as { id: string };
        await route.fulfill({ status: 409, json: { status: 'busy', id } });
      });

      await run.click();
      await expect(panel.getByRole('alert')).toHaveText(
        'Another test is already in progress. Please try again later.',
      );
      await expect(
        panel.getByRole('progressbar', { name: /^Progress of the other test: \d of 4 steps$/ }),
      ).toBeVisible();
      await expect(panel.getByRole('list', { name: 'Job steps' })).toContainText('Run the tests');
      await expect(run).toBeDisabled();

      await expect(panel.getByRole('status')).toHaveText(/^The other test is done: \d+ passed/, {
        timeout: 15_000,
      });
      await expect(panel.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('radio', { name: /Your run/ })).toHaveCount(0);
      await expect(run).toBeEnabled();
    });
  });

  /**
   * Steps:
   * 1. Check the panel says runs are simulated here, with a few tests and Chromium picked.
   * 2. Press Run and check the button shows "Running…" and the job's steps are listed.
   * 3. Check the run ends with a full bar, and the next run has to wait.
   * 4. Check the page scrolled to the report by itself, below the sticky header.
   * 5. Check the run is at the end of the history.
   */
  test('follows a run to the end, then waits before the next', async ({ page }) => {
    const panel = runner(page);
    await expect(panel.getByText('Simulated', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Tests 5 tests' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Browsers Chromium' })).toBeVisible();

    const run = panel.getByRole('button', { name: 'Run 5 tests' });
    await run.click();
    await expect(panel.getByRole('button', { name: 'Running…' })).toBeDisabled();
    await expect(panel.getByRole('list', { name: 'Job steps' }).getByRole('listitem')).toHaveCount(
      4,
    );

    await waitForEnd(page);
    await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    await expect(run).toBeDisabled();
    await expect(panel.getByText(/^Next run in \d+ s$/)).toBeVisible();

    const report = page.getByRole('heading', { name: 'Browse a CI run' });
    const header = page.getByRole('banner');
    await expect
      .poll(async () => {
        const [title, bar] = [await report.boundingBox(), await header.boundingBox()];
        return title && bar ? title.y - (bar.y + bar.height) : -1;
      })
      .toBeGreaterThanOrEqual(0);
    await expect(report).toBeInViewport();

    const history = page.getByRole('region', { name: 'Run history' });
    await history.getByRole('button', { name: 'Show as a table' }).click();
    await expect(history.getByRole('row').nth(1)).toContainText('Your run 1');
  });

  /**
   * Steps:
   * 1. In the Tests tree, untick the site folder, search for "share" and pick that file.
   * 2. In the Browsers menu, swap Chromium for Firefox and WebKit.
   * 3. Run, and check the run browser switches to "Your run 1" with those tests and browsers,
   *    and the older runs are still listed.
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
    await waitForEnd(page);

    await expect(page.getByRole('radio', { name: /Your run 1/ })).toBeChecked();
    await showAllRuns(page);
    await expect(page.getByRole('radio', { name: /^Run 57 / })).toHaveCount(1);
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

  /**
   * Steps:
   * 1. In the Browsers menu, check only browsers are offered.
   * 2. Untick Chromium, clear the tests and pick the API folder.
   * 3. Run, and check the results come from the API project alone.
   */
  test('runs API tests without a browser', async ({ page }) => {
    await page.getByRole('button', { name: /^Browsers/ }).click();
    const browsers = page.getByRole('dialog', { name: 'Pick browsers' });
    await expect(browsers.getByRole('checkbox')).toHaveCount(5);
    await browsers.getByRole('checkbox', { name: 'Chromium' }).click();
    await page.keyboard.press('Escape');
    await expect(browsers).toHaveCount(0);

    await page.getByRole('button', { name: /^Tests/ }).click();
    const menu = page.getByRole('dialog', { name: 'Pick tests' });
    const all = menu.getByRole('checkbox', { name: /^All tests/ });
    await all.click();
    await all.click();
    await menu.getByRole('checkbox', { name: /^api \(/ }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Run \d+ tests$/ }).click();
    await waitForEnd(page);
    const table = page.getByRole('table', { name: 'Results by browser project' });
    await expect(table.getByRole('rowheader')).toHaveText(['API']);
  });
});
