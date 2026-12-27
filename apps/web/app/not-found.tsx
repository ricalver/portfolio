/**
 * The 404 page.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { BrokenLinkReport } from '@/components/features/broken-link/BrokenLinkReport';

/** Title for the 404 page. */
export const metadata: Metadata = {
  title: 'Page not found',
};

/** Shown for any unknown address, with a way back home and a one-click report of the broken link. */
export default function NotFound() {
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>404 Not Found</h1>
        <p className="lede">There is no page at this address. It may have moved.</p>
      </header>
      <div className="actions">
        <Link href="/" className="button button-primary">
          Go to the home page
        </Link>
        <BrokenLinkReport />
      </div>
    </div>
  );
}
