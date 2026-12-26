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

/** Rendered per request, so newly released tests show up and the server's own settings apply. */
export const dynamic = 'force-dynamic';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Test runs',
  description:
    'Run the Playwright tests behind this site, browse its CI runs, and read each test’s code.',
};

/** The test runs page: an intro, then the runner, the run history and the run browser. */
export default function TestsPage() {
  const backend = testRunsBackend();
  const { mode, branch, waitSeconds } = backend;
  // At once, from memory. The browser asks for the runs, which can mean waiting for GitHub.
  const live = backend.latest();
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
      <TestLab live={withoutCode(live)} runner={{ mode, branch, waitSeconds }} />
    </div>
  );
}
