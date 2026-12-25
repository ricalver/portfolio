/**
 * Route `/tests`: this site's Playwright runs, and a way to start one.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { TestLab } from '@/components/features/test-lab/TestLab';
import { testRunsBackend } from '@/lib/test-runs/backend';
import { withoutCode } from '@/lib/test-runs/model';
import { runnableTests } from '@/lib/test-runs/selection';

/** Rendered per request, so new CI runs show up and the server's own settings apply. */
export const dynamic = 'force-dynamic';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Test runs',
  description:
    'Run the Playwright tests behind this site, browse its CI runs, and read each test’s code.',
};

/** The test runs page: an intro, then the runner, the run history and the run browser. */
export default async function TestsPage() {
  const backend = testRunsBackend();
  const { mode, branch, waitSeconds } = backend;
  const { live, history, checkedAt } = await backend.list();
  // The run the page opens on. The rest are fetched when picked.
  const newestId = history.findLast(({ detailed }) => detailed)?.id;
  const newest = newestId ? (await backend.progress(newestId).catch(() => null))?.run : undefined;
  const count = runnableTests(live).length;
  return (
    <div className="shell page tests-page">
      <header className="page-header">
        <h1>Test runs</h1>
        <p className="lede">
          Before each release, this site has to pass {count} tests: in three browsers, on two
          emulated phones, against its API and by calling its IVR. Pick some and run them, or open a
          CI run and read the code behind each result.
        </p>
      </header>
      <TestLab
        live={withoutCode(live)}
        newest={withoutCode(newest ?? live)}
        history={history}
        checkedAt={checkedAt}
        runner={{ mode, branch, waitSeconds }}
      />
    </div>
  );
}
