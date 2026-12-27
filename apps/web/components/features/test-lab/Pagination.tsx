'use client';

/**
 * The controls that page through the test list on `/tests`: Shadcn Space's `pagination-05`, on the
 * site's own Select and Button.
 *
 * @packageDocumentation
 */

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/** How many rows a visitor can have on a page. */
export const pageSizes = [10, 25, 50, 100, 200, 500] as const;

/** How many rows a page has until the visitor picks another number. */
export const defaultPageSize = 50;

/** Picks the rows per page, says which rows show, and goes to other pages. */
export function Pagination({
  label,
  page,
  pageSize,
  total,
  live = false,
  onPage,
  onPageSize,
}: {
  /** Names these controls for screen readers. */
  label: string;
  /** The page that shows, from 1. */
  page: number;
  pageSize: number;
  /** How many rows there are in all. */
  total: number;
  /** Whether to announce which rows show. Of two copies on a page, only one should. */
  live?: boolean;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const id = useId();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const buttons = [
    { name: 'First page', Icon: ChevronsLeft, to: 1 },
    { name: 'Previous page', Icon: ChevronLeft, to: Math.max(1, page - 1) },
    { name: 'Next page', Icon: ChevronRight, to: Math.min(pageCount, page + 1) },
    { name: 'Last page', Icon: ChevronsRight, to: pageCount },
  ];
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3 text-sm text-muted-foreground"
    >
      <div className="flex items-center gap-2">
        <span id={id}>Rows per page</span>
        <Select value={String(pageSize)} onValueChange={(value) => onPageSize(Number(value))}>
          <SelectTrigger
            aria-labelledby={id}
            className="w-20 bg-background text-foreground data-[size=default]:h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {pageSizes.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-4">
        <p className="m-0 tabular-nums" aria-live={live ? 'polite' : undefined}>
          {start + 1}–{Math.min(start + pageSize, total)} of {total}
        </p>
        <div className="flex items-center gap-1">
          {buttons.map(({ name, Icon, to }) => (
            <Button
              key={name}
              variant="outline"
              aria-label={name}
              // Not `disabled`, which would drop the keyboard's focus on the last page.
              aria-disabled={to === page}
              onClick={() => {
                if (to !== page) onPage(to);
              }}
              className="size-11 text-foreground aria-disabled:cursor-default aria-disabled:opacity-50"
            >
              <Icon aria-hidden="true" />
            </Button>
          ))}
        </div>
      </div>
    </nav>
  );
}
