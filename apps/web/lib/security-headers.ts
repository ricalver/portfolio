/**
 * The security headers sent with every response from the site (ADR 0033). `next.config.ts`
 * applies them, so they cover pages, API routes and static files alike.
 *
 * @packageDocumentation
 */

import { bridgeUrl } from './voice/bridge';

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
 * The browser phone's WebSocket to the SIP bridge is in `connect-src`. On the live site the
 * bridge is on this site's own origin, which `'self'` covers; on the local stack it is
 * `ws://localhost:8081`, another origin, so the bridge's origin is listed as well. `wss:` lets
 * the phone call any other SIP address the visitor types, straight from the browser to that
 * address's own server (ADR 0033); only secure WebSockets, never plain `ws:` elsewhere.
 *
 * @param nodeEnv - `NODE_ENV`; `development` also allows the `eval` that React's dev tools use.
 * @param voiceBridgeUrl - `VOICE_BRIDGE_URL`, the bridge's address; unset means the local stack.
 * @returns The policy as one header value.
 */
export function contentSecurityPolicy(
  nodeEnv: string | undefined,
  voiceBridgeUrl?: string,
): string {
  const evalInDev = nodeEnv === 'development' ? " 'unsafe-eval'" : '';
  const bridge = new URL(bridgeUrl(voiceBridgeUrl)).origin;
  return [
    "default-src 'self'",
    `connect-src 'self' ${bridge} wss:`,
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
 * @param voiceBridgeUrl - `VOICE_BRIDGE_URL`, passed on to {@link contentSecurityPolicy}.
 * @returns The headers for every response.
 */
export function securityHeaders(
  nodeEnv: string | undefined,
  voiceBridgeUrl?: string,
): ResponseHeader[] {
  return [
    {
      key: 'Content-Security-Policy-Report-Only',
      value: contentSecurityPolicy(nodeEnv, voiceBridgeUrl),
    },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    // Other sites' windows that open this site, or that it opens, get no handle on its window.
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Browser features the site does not use, and the microphone for this site's own pages
    // only, for the browser phone.
    {
      key: 'Permissions-Policy',
      value: 'camera=(), display-capture=(), geolocation=(), microphone=(self), payment=(), usb=()',
    },
  ];
}
