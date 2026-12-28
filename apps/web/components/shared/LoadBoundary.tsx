'use client';

/**
 * Keeps a part of a page that loads on its own, such as a chart, from taking the whole page down
 * when it can't load. That happens when the connection drops, or when the page was open during a
 * deploy and the file it asks for is gone.
 *
 * @packageDocumentation
 */

import { catchError } from 'next/error';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/** Loads the page again, which also brings the current names of the site's files. */
export function reloadPage(): void {
  window.location.reload();
}

/** Shows `fallback` in place of its children once one of them fails to load or to render. */
export const LoadBoundary = catchError(({ fallback }: { fallback: ReactNode }) => fallback);

/**
 * What a part shows when it did not load, with a button that loads the page again. React keeps
 * a failed import, so only a new page tries again.
 */
export function LoadFailed({
  children,
}: {
  /** What did not load, as a sentence. */
  children: ReactNode;
}) {
  return (
    <div role="status" className="flex flex-col items-start gap-3">
      <p className="m-0">{children}</p>
      <Button variant="outline" onClick={reloadPage}>
        Reload the page
      </Button>
    </div>
  );
}
