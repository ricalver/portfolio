'use client';

/**
 * Loads the site's phone after the page, so its code stays off every page's first load.
 *
 * @packageDocumentation
 */

import dynamic from 'next/dynamic';

/** The phone widget, loaded in the browser only. Takes the props of `SitePhone`. */
export const SitePhoneLoader = dynamic(
  () => import('./SitePhone').then((module) => module.SitePhone),
  { ssr: false },
);
