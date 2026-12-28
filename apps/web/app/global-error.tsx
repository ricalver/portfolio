'use client';

/**
 * The error page for a failure in the root layout itself, such as in the header. It replaces the
 * layout, so it brings its own document, fonts and styles.
 *
 * @packageDocumentation
 */

import '@fontsource-variable/schibsted-grotesk';
import './styles.css';
import { PageError } from '@/components/shared/PageError';
import { site } from '@/lib/site';

/** Shown in place of the whole document. */
export default function GlobalError() {
  return (
    <html lang="en">
      <head>
        <title>{`Something went wrong | ${site.name}`}</title>
      </head>
      <body>
        <main id="main">
          <PageError />
        </main>
      </body>
    </html>
  );
}
