/**
 * The run history on `/tests` against GitHub itself: the page has to list
 * every run that ran tests or failed, and no other.
 *
 * The page says when its server last asked GitHub, so the test compares the runs that had
 * finished by then. That holds for the live site, which asks every few minutes, and for the
 * suite's own server, which shows the runs saved in the repo.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation), and the first also against the live site after a
 * deploy.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';

const repository = 'ricalver/portfolio';

/** The workflows the page lists, and what it calls their runs. */
const workflows = [
  { file: 'ci.yml', prefix: 'Run' },
  { file: 'visitor-tests.yml', prefix: 'Visitor run' },
];

/** How the page words GitHub's conclusions. */
const outcomes: Record<string, string> = {
  success: 'Passed',
  failure: 'Failed',
  cancelled: 'Canceled',
  skipped: 'Skipped',
  timed_out: 'Timed out',
};

/** A run as GitHub's API lists it, as far as this test reads it. */
interface GitHubRun {
  run_number: number;
  html_url: string;
  conclusion: string;
  created_at: string;
  updated_at: string;
  head_repository: { full_name: string } | null;
}

/** One page, of 100, of a list in GitHub's Actions API. */
async function askGitHub<T>(path: string, params: Record<string, string | number>): Promise<T> {
  // Without a token GitHub allows 60 requests an hour, enough on a laptop. CI passes its own.
  const token = process.env.GITHUB_TOKEN;
  const url = new URL(`https://api.github.com/repos/${repository}/actions/${path}`);
  for (const [name, value] of Object.entries({ per_page: 100, ...params })) {
    url.searchParams.set(name, String(value));
  }
  // Not Playwright's `request`: a failed test's trace would keep the token, and CI uploads traces.
  const response = await fetch(url, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  expect(response.ok, `GitHub answered ${response.status}`).toBe(true);
  return (await response.json()) as T;
}

/** GitHub's finished runs of one workflow, every page of them. */
async function finishedRuns(file: string): Promise<GitHubRun[]> {
  const runs: GitHubRun[] = [];
  for (let page = 1; ; page += 1) {
    const { workflow_runs: found } = await askGitHub<{ workflow_runs: GitHubRun[] }>(
      `workflows/${file}/runs`,
      { status: 'completed', page },
    );
    runs.push(...found);
    if (found.length < 100) return runs;
  }
}

/** The ids of the runs that ran tests: those that kept results for the page. */
async function testedRuns(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let page = 1; ; page += 1) {
    const { artifacts } = await askGitHub<{ artifacts: { workflow_run: { id: number } }[] }>(
      'artifacts',
      { name: 'test-results', page },
    );
    for (const artifact of artifacts) ids.add(String(artifact.workflow_run.id));
    if (artifacts.length < 100) return ids;
  }
}

/** Opens the history table and returns its cells' text, row by row, without the headings. */
async function tableRows(page: Page): Promise<string[][]> {
  await page.getByRole('button', { name: 'Show as a table' }).click();
  const table = page.getByRole('table', { name: 'Run history' });
  await expect(table).toBeVisible();
  // In one go: a locator call for each of hundreds of rows would take a minute.
  return table.evaluate((element) =>
    [...(element as HTMLTableElement).tBodies[0]!.rows].map((row) => [
      row.querySelector('a')?.href ?? '',
      row.querySelector('time')?.dateTime ?? '',
      ...[...row.cells].map((cell) => cell.innerText.trim()),
    ]),
  );
}

test.describe('run history', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests');
  });

  /**
   * Steps:
   * 1. Read when the page's server last asked GitHub.
   * 2. Ask GitHub for every finished run of CI and of visitors, and keep those done by then.
   * 3. Open the table and check each run in it is one of those, with the same name, link, date
   *    and outcome.
   * 4. Check every failed run is in it, no canceled one is, and any other run left out kept no
   *    test results on GitHub.
   * 5. Check the charts have as many runs as the table.
   */
  test('has every run on GitHub that ran tests or failed @smoke', async ({ page }) => {
    const history = page.getByRole('region', { name: 'Run history' });
    const checkedAt = await history.getByRole('time').first().getAttribute('datetime');
    // GitHub's list can lag a run's end by a moment, so the last two minutes are left out.
    const settled = new Date(Date.parse(checkedAt!) - 120_000).toISOString();

    const onGitHub = new Map<string, string>();
    const conclusions = new Map<string, string>();
    const unsettled = new Set<string>();
    for (const { file, prefix } of workflows) {
      for (const run of await finishedRuns(file)) {
        // Runs of forks are left out: their pull requests could upload any results.
        if (run.head_repository?.full_name !== repository) continue;
        const created = new Date(run.created_at).toISOString();
        const outcome = outcomes[run.conclusion] ?? run.conclusion;
        onGitHub.set(run.html_url, `${prefix} ${run.run_number}, ${created}, ${outcome}`);
        conclusions.set(run.html_url, run.conclusion);
        if (new Date(run.updated_at).toISOString() > settled) unsettled.add(run.html_url);
      }
    }

    const rows = await tableRows(page);
    const onPage = new Map(
      rows.map(([url, date, name, , , outcome]) => [
        url!,
        `${name!.split('\n')[0]!.replace(/\s*\(opens.*$/, '')}, ${date}, ${outcome}`,
      ]),
    );
    expect(onPage.size).toBe(rows.length);
    // Runs that ended after the page's server looked may be on either side.
    for (const url of unsettled) {
      onGitHub.delete(url);
      onPage.delete(url);
    }
    expect(onGitHub.size).toBeGreaterThan(50);
    const canceled = (url: string) => conclusions.get(url) === 'cancelled';
    expect([...onPage.keys()].filter(canceled)).toEqual([]);
    const untested = rows.filter((row) => row.some((cell) => cell.endsWith('None')));
    for (const [, , name, , , outcome] of untested) {
      expect(outcome, `${name} ran no tests`).toMatch(/^(Failed|Timed out|startup failure)$/);
    }

    // GitHub says which runs failed, and by the results they kept, which ran tests. Runs from
    // before the site kept results count only if the page has them.
    const tested = await testedRuns();
    const expected = [...onGitHub].filter(([url]) => {
      if (canceled(url)) return false;
      const failed = ['failure', 'timed_out', 'startup_failure'].includes(conclusions.get(url)!);
      return failed || tested.has(url.split('/').at(-1)!) || onPage.has(url);
    });
    expect(Object.fromEntries(onPage)).toEqual(Object.fromEntries(expected));

    for (const chart of ['Results per run', 'Total time per run']) {
      await expect(
        history.getByRole('group', { name: `${chart}, ${rows.length} runs` }),
      ).toBeVisible();
    }
  });

  /**
   * Steps:
   * 1. Open the table and check it starts with the newest run and says so.
   * 2. Sort by date again and check the oldest run comes first.
   * 3. Sort by failed tests and check the counts go down, with runs that have none last.
   */
  test('the table sorts by any column, newest first to begin with', async ({ page }) => {
    const table = page.getByRole('table', { name: 'Run history' });
    const heading = (name: string) => table.getByRole('columnheader', { name });
    const dates = (rows: string[][]) => rows.map(([, date]) => date!);
    const readAgain = () =>
      table.evaluate((element) =>
        [...(element as HTMLTableElement).tBodies[0]!.rows].map((row) => [
          row.cells[5]!.innerText.trim(),
          row.querySelector('time')!.dateTime,
        ]),
      );

    const newestFirst = dates(await tableRows(page));
    await expect(heading('Date')).toHaveAttribute('aria-sort', 'descending');
    expect(newestFirst).toEqual(newestFirst.toSorted().toReversed());

    await heading('Date').getByRole('button').click();
    await expect(heading('Date')).toHaveAttribute('aria-sort', 'ascending');
    expect(dates(await readAgain())).toEqual(newestFirst.toSorted());

    await heading('Failed').getByRole('button').click();
    await expect(heading('Failed')).toHaveAttribute('aria-sort', 'descending');
    const failed = (await readAgain()).map(([count]) =>
      /^\d+$/.test(count!) ? Number(count) : -1,
    );
    expect(failed).toEqual(failed.toSorted((a, b) => b - a));
  });
});
