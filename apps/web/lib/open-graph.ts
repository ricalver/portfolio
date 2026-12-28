/**
 * What every page's link preview has in common (Open Graph, https://ogp.me). LinkedIn, Facebook
 * and chat apps read it when someone shares a page.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { site } from './site';

/**
 * The shared Open Graph fields. Next.js replaces a layout's `openGraph` with a page's, so a page
 * that sets its own starts from these.
 */
export const sharedOpenGraph = {
  type: 'website',
  siteName: site.name,
  locale: 'en_US',
  // Relative to the page being shown, so each page names its own address.
  url: './',
} satisfies Metadata['openGraph'];
