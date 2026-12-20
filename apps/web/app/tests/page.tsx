/**
 * Route `/tests`: this site's Playwright runs, and a demo of running them.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { TestLab } from '@/components/TestLab';
import { sampleRuns } from '@/lib/test-runs/sample';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Test runs',
  description:
    'Browse the Playwright runs behind this site, read the code of each test, and try a run.',
};

/** The test runs page: an intro, then the demo runner and the run browser. */
export default function TestsPage() {
  return (
    <div className="shell page tests-page">
      <header className="page-header">
        <h1>Test runs</h1>
        <p className="lede">
          Before each release, this site has to pass {sampleRuns.tests.length} Playwright tests in
          three browsers, on two emulated phones and against its API. Pick some and run them, or
          open a CI run and read the code behind each result.
        </p>
      </header>
      <TestLab file={sampleRuns} />
    </div>
  );
}
