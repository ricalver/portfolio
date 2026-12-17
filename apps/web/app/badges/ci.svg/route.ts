/**
 * Route `GET /badges/ci.svg`: GitHub's CI status badge, fetched by the site's server and
 * cached for five minutes, so visitors' browsers never contact GitHub (ADR 0012).
 *
 * @packageDocumentation
 */

import { ciBadgeSource, maxBadgeBytes, unknownBadge } from '@/lib/badge';

/**
 * Fetched per request (from Next's data cache), not once at build, so the build needs no
 * network and the badge follows CI.
 */
export const dynamic = 'force-dynamic';

/** How long browsers and the server's cache keep a badge, in seconds. */
const maxAge = 300;

/**
 * Serves the badge. Anything but a small SVG from GitHub (an error, a timeout, an HTML page,
 * something oversized) is replaced with a "status unknown" badge, cached for a minute only.
 *
 * The SVG is shown with `<img>`, where scripts never run; the sandboxing CSP also covers a
 * visitor opening the address directly.
 */
export async function GET(): Promise<Response> {
  try {
    const response = await fetch(ciBadgeSource, {
      next: { revalidate: maxAge },
      signal: AbortSignal.timeout(5000),
    });
    const type = response.headers.get('content-type') ?? '';
    const svg = response.ok && type.startsWith('image/svg+xml') ? await response.text() : '';
    if (svg.trimStart().startsWith('<svg') && Buffer.byteLength(svg) <= maxBadgeBytes) {
      return badge(svg, maxAge);
    }
  } catch {
    // Unreachable or too slow: fall through to the unknown badge.
  }
  return badge(unknownBadge, 60);
}

function badge(svg: string, seconds: number): Response {
  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': `public, max-age=${seconds}`,
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
