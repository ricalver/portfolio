/**
 * A link from `/tests` to a run on GitHub.
 *
 * @packageDocumentation
 */

import { ExternalLinkIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Opens in a new tab, so the results and a run in progress stay where they are, and says so. */
export function RunLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
      <ExternalLinkIcon aria-hidden="true" className="ml-1 inline size-3.5 align-baseline" />{' '}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
