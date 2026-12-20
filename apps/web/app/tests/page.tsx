/**
 * Route `/tests`: this site's Playwright runs, and a way to start one.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { TestLab } from '@/components/TestLab';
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
  const { runs, history } = await backend.list();
  const shown = runs.map(withoutCode);
  const count = shown[0] ? runnableTests(shown[0]).length : 0;
  return (
    <div className="shell page tests-page">
      <header className="page-header">
        <h1>Test runs</h1>
        <p className="lede">
          Before each release, this site has to pass {count} Playwright tests in three browsers, on
          two emulated phones and against its API. Pick some and run them, or open a CI run and read
          the code behind each result.
        </p>
      </header>
      <TestLab runs={shown} history={history} runner={{ mode, branch, waitSeconds }} />
    </div>
  );
}
