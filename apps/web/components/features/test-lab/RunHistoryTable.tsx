'use client';

/**
 * The run history on `/tests` as a table, sorted by the column the visitor picks.
 *
 * @packageDocumentation
 */

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  conclusionLabel,
  formatDateTime,
  formatDuration,
  hasResults,
  type HistoryEntry,
} from '@/lib/test-runs/model';
import { cn } from '@/lib/utils';
import { RunLink } from './RunLink';

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, text: sortFn_text },
});

const column = createColumnHelper<typeof features, HistoryEntry>();

/** A count or a time, or why there is none. Runs without one sort last, whichever way. */
const numberColumn = (
  key: 'passed' | 'failed' | 'skipped' | 'durationMs',
  header: string,
  format: (value: number) => string = String,
) =>
  column.accessor((run) => (hasResults(run) ? run[key] : undefined), {
    id: key,
    header,
    sortFn: 'basic',
    sortUndefined: 'last',
    cell: ({ getValue, row }) => {
      const value = getValue();
      if (value !== undefined) return format(value);
      return (
        <>
          <span aria-hidden="true">{row.original.unread ? '…' : '–'}</span>
          <span className="sr-only">{row.original.unread ? 'Not loaded yet' : 'None'}</span>
        </>
      );
    },
  });

const columns = column.columns([
  column.accessor('name', {
    header: 'Run',
    // By number, so Run 9 comes before Run 10.
    sortFn: 'alphanumeric',
    cell: ({ row: { original: run } }) =>
      run.url ? <RunLink url={run.url}>{run.name}</RunLink> : run.name,
  }),
  column.accessor('branch', {
    header: 'Branch',
    sortFn: 'text',
    cell: ({ getValue }) => (
      <code className="block max-w-56 min-w-36 whitespace-normal wrap-anywhere">{getValue()}</code>
    ),
  }),
  column.accessor('startedAt', {
    header: 'Date',
    sortFn: 'basic',
    sortDescFirst: true,
    cell: ({ getValue }) => <time dateTime={getValue()}>{formatDateTime(getValue())}</time>,
  }),
  column.accessor(({ conclusion }) => conclusionLabel(conclusion), {
    id: 'conclusion',
    header: 'Outcome',
    sortFn: 'text',
  }),
  numberColumn('passed', 'Passed'),
  numberColumn('failed', 'Failed'),
  numberColumn('skipped', 'Skipped'),
  numberColumn('durationMs', 'Total time', formatDuration),
]);

const numeric = new Set(['passed', 'failed', 'skipped', 'durationMs']);

const sortIcons = { asc: ArrowUpIcon, desc: ArrowDownIcon };
const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

/** Every run in `history`, newest first until the visitor sorts by another column. */
export function RunHistoryTable({ history }: { history: HistoryEntry[] }) {
  const table = useTable({
    features,
    data: history,
    columns,
    getRowId: (run) => run.id,
    initialState: { sorting: [{ id: 'startedAt', desc: true }] },
    // One column is always sorted: a third press flips it again instead of dropping the order.
    enableSortingRemoval: false,
  });
  return (
    <div className="run-history-table">
      <Table aria-label="Run history">
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const { id } = header.column;
                const sorted = header.column.getIsSorted();
                const Icon = sorted ? sortIcons[sorted] : ChevronsUpDownIcon;
                return (
                  <TableHead
                    key={id}
                    scope="col"
                    aria-sort={sorted ? ariaSort[sorted] : 'none'}
                    className={numeric.has(id) ? 'text-right' : ''}
                  >
                    <Button
                      variant="ghost"
                      onClick={header.column.getToggleSortingHandler()}
                      className="-mx-2 min-h-9 px-2 has-[>svg]:px-2 text-foreground pointer-coarse:min-h-11"
                    >
                      <table.FlexRender header={header} />
                      <Icon
                        aria-hidden="true"
                        className={cn('size-3.5', !sorted && 'opacity-50')}
                      />
                    </Button>
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getAllCells().map((cell) => {
                const content = <table.FlexRender cell={cell} />;
                if (cell.column.id === 'name') {
                  return (
                    <TableHead key={cell.id} scope="row">
                      {content}
                    </TableHead>
                  );
                }
                const bad =
                  (cell.column.id === 'failed' && row.original.failed > 0) ||
                  (cell.column.id === 'conclusion' && row.original.conclusion === 'failure');
                return (
                  <TableCell
                    key={cell.id}
                    className={cn(
                      numeric.has(cell.column.id) && 'text-right tabular-nums',
                      bad && 'font-bold text-destructive',
                    )}
                  >
                    {content}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
