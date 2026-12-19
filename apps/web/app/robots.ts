/**
 * `GET /robots.txt`: every crawler may index the pages; the API and badge proxy are off
 * limits. Points crawlers at the sitemap.
 *
 * @packageDocumentation
 */

import type { MetadataRoute } from 'next';
import { disallowedPaths, siteOrigin } from '@/lib/crawl';

/** Builds the robots.txt rules. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: [...disallowedPaths] },
    sitemap: `${siteOrigin}/sitemap.xml`,
  };
}
