/**
 * What crawlers are told: which pages to index and which paths to leave alone. Read by
 * `app/robots.ts` and `app/sitemap.ts`.
 *
 * @packageDocumentation
 */

import { site } from '@/lib/site';

/** The site's origin, with no trailing slash. */
export const siteOrigin = `https://${site.domain}`;

/**
 * Every public page, in sitemap order. Experience and Projects are sections of the home page,
 * so they have no entries of their own.
 */
export const indexedPaths = ['/', '/tests', '/contact', '/privacy', '/terms'] as const;

/** Paths with nothing to index: the contact API and the CI badge proxy. */
export const disallowedPaths = ['/api/', '/badges/'] as const;
