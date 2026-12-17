/**
 * Route `/tests`: this site's Playwright runs, and a demo of running the smoke tests.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { SmokeRunDemo } from '@/components/SmokeRunDemo';
import { TestRunBrowser } from '@/components/TestRunBrowser';
import { sampleRuns } from '@/lib/test-runs/sample';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Test runs',
  description: 'Browse the Playwright runs behind this site, and watch the smoke tests run.',
};

/** The test runs page: an intro, the smoke test demo and the run browser. */
export default function TestsPage() {
  const browsers = sampleRuns.projects.filter((project) => project !== 'api').length;
  return (
    <div className="shell page tests-page">
      <header className="page-header">
        <h1>Test runs</h1>
        <p className="lede">
          Every change to this site runs {sampleRuns.tests.length} Playwright tests across{' '}
          {browsers} browsers and an API project before it can merge. Watch the smoke tests run, or
          open a CI run and see what each test checked.
        </p>
      </header>
      <SmokeRunDemo file={sampleRuns} />
      <TestRunBrowser file={sampleRuns} />
    </div>
  );
}
