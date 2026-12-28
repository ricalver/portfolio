'use client';

/**
 * Loads the site's phone after the page, so its code stays off every page's first load.
 *
 * @packageDocumentation
 */

import dynamic from 'next/dynamic';
import { LoadBoundary } from '@/components/shared/LoadBoundary';
import { PhoneLoadFailed } from './PhoneLoadFailed';
import type { SitePhoneProps } from './SitePhone';

const SitePhone = dynamic(() => import('./SitePhone').then((module) => module.SitePhone), {
  ssr: false,
});

/**
 * The phone widget, loaded in the browser only. If it can't load, the page stays as it is and a
 * small card says so.
 *
 * @param props - The props of `SitePhone`.
 */
export function SitePhoneLoader(props: SitePhoneProps) {
  return (
    <LoadBoundary fallback={<PhoneLoadFailed />}>
      <SitePhone {...props} />
    </LoadBoundary>
  );
}
