'use client';

/**
 * What an unexpected error shows in place of a page.
 *
 * @packageDocumentation
 */

import { Button } from '@/components/ui/button';
import { reloadPage } from './LoadBoundary';

/**
 * The error page: what happened, a button that loads the page again, and the way home. Both load
 * a whole new page, because the one in memory is what failed.
 */
export function PageError() {
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>Something went wrong</h1>
        <p className="lede">This page did not load. Try again, or go to the home page.</p>
      </header>
      <div className="actions">
        <Button onClick={reloadPage}>Try again</Button>
        <Button asChild variant="outline">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full page load, see above */}
          <a href="/">Go to the home page</a>
        </Button>
      </div>
    </div>
  );
}
