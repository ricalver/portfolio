'use client';

/**
 * Past CI runs on `/tests`: charts of their results and run times, and the same as a table.
 *
 * @packageDocumentation
 */

import { ChevronRightIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { LoadBoundary, LoadFailed } from '@/components/shared/LoadBoundary';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDateTime, type HistoryEntry } from '@/lib/test-runs/model';
import { LoadingOver } from './LoadingOver';
import { RunHistoryTable } from './RunHistoryTable';

// Recharts is big and draws only in the browser, so it loads after the page.
const loadCharts = () => import('./RunHistoryCharts');
const RunHistoryCharts = dynamic(loadCharts, {
  ssr: false,
  loading: () => <LoadingOver label="Loading the charts…" className="h-112" />,
});

/** Charts of past runs, oldest to newest, with a table for exact numbers. */
export function RunHistory({
  history,
  checkedAt,
  failed,
}: {
  /** The runs to show, oldest first, or null until they have loaded. */
  history: HistoryEntry[] | null;
  /** When GitHub was last asked for its runs. */
  checkedAt: string;
  /** Whether the runs did not load. */
  failed: boolean;
}) {
  // Along with the runs rather than after them.
  useEffect(() => {
    // If it fails, drawing the charts tries again.
    loadCharts().catch(() => {});
  }, []);
  if (!history) {
    return (
      <section className="run-card run-history relative" aria-labelledby="history-title">
        <h2 id="history-title">Run history</h2>
        {failed ? (
          <p role="status" className="run-note min-h-184 sm:min-h-168">
            The run history did not load. Trying again.
          </p>
        ) : (
          <LoadingOver label="Loading the run history…" className="static min-h-184 sm:min-h-168">
            <p className="run-note">
              The runs on GitHub Actions that ran this site&apos;s tests or failed, by CI on any
              branch and by visitors.
            </p>
            <div className="h-136" />
            <Button variant="outline" className="h-11 text-base text-foreground" disabled>
              Show as a table
            </Button>
          </LoadingOver>
        )}
      </section>
    );
  }
  if (history.length === 0) return null;
  return (
    <section className="run-card run-history" aria-labelledby="history-title">
      <h2 id="history-title">Run history</h2>
      <p className="run-note">
        The {history.length} runs on GitHub Actions that ran this site&apos;s tests or failed, by CI
        on any branch and by visitors, as of{' '}
        <time dateTime={checkedAt}>{formatDateTime(checkedAt)}</time>. A dash marks a run that
        failed with no test results. Short bars are visitors&apos; picks and pull requests, which
        run fewer tests. Select a bar or a point to open its run on GitHub.
      </p>

      <LoadBoundary fallback={<LoadFailed>The charts did not load.</LoadFailed>}>
        <RunHistoryCharts history={history} />
      </LoadBoundary>

      <Collapsible className="mt-4">
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="group h-11 text-base text-foreground">
            <ChevronRightIcon aria-hidden="true" className="group-data-[state=open]:rotate-90" />
            Show as a table
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-4">
          <RunHistoryTable history={history} />
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
