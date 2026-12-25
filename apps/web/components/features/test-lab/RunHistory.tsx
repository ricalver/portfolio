'use client';

/**
 * Past CI runs on `/tests`: charts of their results and run times, and the same as a table.
 *
 * @packageDocumentation
 */

import { ChevronRightIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { formatDateTime, hasResults, type HistoryEntry } from '@/lib/test-runs/model';
import { RunHistoryTable } from './RunHistoryTable';

// Recharts is big and draws only in the browser, so it loads after the page.
const RunHistoryCharts = dynamic(() => import('./RunHistoryCharts'), {
  ssr: false,
  loading: () => <p className="h-112 text-muted-foreground">Loading the charts…</p>,
});

/** Charts of past runs, oldest to newest, with a table for exact numbers. */
export function RunHistory({
  history,
  checkedAt,
}: {
  /** Every run, oldest first. */
  history: HistoryEntry[];
  /** When GitHub was last asked for its runs. */
  checkedAt: string;
}) {
  if (history.length === 0) return null;
  const tested = history.filter(hasResults).length;
  return (
    <section className="run-card run-history" aria-labelledby="history-title">
      <h2 id="history-title">Run history</h2>
      <p className="run-note">
        All {history.length} runs GitHub Actions finished for this site, by CI on any branch and by
        visitors, as of <time dateTime={checkedAt}>{formatDateTime(checkedAt)}</time>. {tested} ran
        tests. A dash marks the rest, which only checked other files or were canceled. Short bars
        are visitors&apos; picks and pull requests, which run fewer tests. Select a bar or a point
        to open its run on GitHub.
      </p>

      <RunHistoryCharts history={history} />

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
