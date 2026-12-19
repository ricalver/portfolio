/**
 * `GET /sitemap.xml`: the site's public pages. No `lastModified`, since a build date would
 * claim every page changed on every deploy.
 *
 * @packageDocumentation
 */

import type { MetadataRoute } from 'next';
import { indexedPaths, siteOrigin } from '@/lib/crawl';

/** Lists every indexed page as an absolute URL, home first. */
export default function sitemap(): MetadataRoute.Sitemap {
  return indexedPaths.map((path) => ({
    url: `${siteOrigin}${path}`,
    changeFrequency: path === '/' ? 'monthly' : 'yearly',
    priority: path === '/' ? 1 : 0.5,
  }));
}
