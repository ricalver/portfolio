'use client';

/**
 * Past CI runs on `/tests`: charts of their results and run times, and the same as a table.
 *
 * @packageDocumentation
 */

import { ChevronRightIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  formatDateTime,
  formatDuration,
  shownBranch,
  type HistoryEntry,
} from '@/lib/test-runs/model';

// Recharts is big and draws only in the browser, so it loads after the page.
const RunHistoryCharts = dynamic(() => import('./RunHistoryCharts'), {
  ssr: false,
  loading: () => <p className="h-112 text-muted-foreground">Loading the charts…</p>,
});

/** Charts of past runs against `develop`, oldest to newest, with a table for exact numbers. */
export function RunHistory({ history }: { history: readonly HistoryEntry[] }) {
  if (history.length === 0) return null;
  return (
    <section className="run-card run-history" aria-labelledby="history-title">
      <h2 id="history-title">Run history</h2>
      <p className="run-note">
        <Badge variant="outline" className="demo-badge">
          Sample data
        </Badge>{' '}
        The last {history.length} CI runs against <code>{shownBranch}</code>, with made-up numbers.
        Runs you start above are not counted.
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
          <Table aria-label="Run history">
            <TableHeader>
              <TableRow>
                <TableHead>Run</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Passed</TableHead>
                <TableHead className="text-right">Failed</TableHead>
                <TableHead className="text-right">Skipped</TableHead>
                <TableHead className="text-right">Total time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.toReversed().map((run) => (
                <TableRow key={run.id}>
                  <TableHead scope="row">{run.id}</TableHead>
                  <TableCell>{formatDateTime(run.startedAt)}</TableCell>
                  <TableCell className="text-right tabular-nums">{run.passed}</TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${run.failed ? 'font-bold text-destructive' : ''}`}
                  >
                    {run.failed}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{run.skipped}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDuration(run.durationMs)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
