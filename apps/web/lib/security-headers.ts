/**
 * The security headers sent with every response from the site (ADR 0033). `next.config.ts`
 * applies them, so they cover pages, API routes and static files alike.
 *
 * @packageDocumentation
 */

/** One response header, in the shape `headers()` in `next.config.ts` expects. */
export interface ResponseHeader {
  /** Header name. */
  key: string;
  /** Header value. */
  value: string;
}

/**
 * Cloudflare Web Analytics: Cloudflare adds this script to the live pages on the way through.
 * It reports to `/cdn-cgi/rum` on this site, so `connect-src` needs nothing extra.
 */
const cloudflareAnalytics = 'https://static.cloudflareinsights.com';

/**
 * Builds the Content-Security-Policy value. Everything comes from this site,
 * except Cloudflare's analytics script.
 *
 * Next.js puts inline scripts in every page, and a static page cannot carry a fresh nonce for
 * them, so `script-src` allows inline scripts. Inline styles cover React `style` attributes,
 * the chart colors and the no-JavaScript styles in the root layout.
 *
 * @param nodeEnv - `NODE_ENV`; `development` also allows the `eval` that React's dev tools use.
 * @returns The policy as one header value.
 */
export function contentSecurityPolicy(nodeEnv: string | undefined): string {
  const evalInDev = nodeEnv === 'development' ? " 'unsafe-eval'" : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${cloudflareAnalytics}${evalInDev}`,
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Lists the security headers. The Content-Security-Policy is Report-Only: browsers log what it
 * would block and block nothing. The others are enforced.
 *
 * @param nodeEnv - `NODE_ENV`, passed on to {@link contentSecurityPolicy}.
 * @returns The headers for every response.
 */
export function securityHeaders(nodeEnv: string | undefined): ResponseHeader[] {
  return [
    { key: 'Content-Security-Policy-Report-Only', value: contentSecurityPolicy(nodeEnv) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    // Other sites' windows that open this site, or that it opens, get no handle on its window.
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Browser features the site does not use. The browser phone (M2) will need the microphone:
    // change it to `microphone=(self)` with that work.
    {
      key: 'Permissions-Policy',
      value: 'camera=(), display-capture=(), geolocation=(), microphone=(), payment=(), usb=()',
    },
  ];
}
