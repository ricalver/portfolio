/**
 * Unit tests for `app/robots.ts` and `app/sitemap.ts`: what crawlers are allowed, and that the
 * sitemap lists every public page on the live domain.
 *
 * @packageDocumentation
 */

import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

describe('robots', () => {
  it('lets every crawler in, except the API and badge proxy', () => {
    expect(robots().rules).toEqual({
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/badges/'],
    });
  });

  it('points at the sitemap on the live domain', () => {
    expect(robots().sitemap).toBe('https://rcalvert.dev/sitemap.xml');
  });
});

describe('sitemap', () => {
  it('lists the public pages, home first, as absolute URLs', () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      'https://rcalvert.dev/',
      'https://rcalvert.dev/tests',
      'https://rcalvert.dev/contact',
      'https://rcalvert.dev/privacy',
      'https://rcalvert.dev/terms',
    ]);
  });

  it('gives no lastModified, so deploys do not mark every page as changed', () => {
    expect(sitemap().every((entry) => entry.lastModified === undefined)).toBe(true);
  });
});
