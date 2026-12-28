'use client';

/**
 * The error page for anything that fails inside a page. The header, footer and phone stay.
 *
 * @packageDocumentation
 */

import { PageError } from '@/components/shared/PageError';

/** Shown in place of a page that failed to load or to render. */
export default function ErrorPage() {
  return <PageError />;
}
