/**
 * Request checks shared by the site's JSON endpoints (`/api/contact`, `/api/broken-link`,
 * `/api/test-runs`, `/api/voice/token`).
 *
 * @packageDocumentation
 */

import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

/** Every endpoint answer is about one request and must never be cached. */
const noStore = { 'Cache-Control': 'no-store' };

/**
 * True unless the browser says the request came from another site. Browsers send Origin on
 * every cross-site POST, so a page elsewhere is caught here; a request with no Origin (curl,
 * a script) is let through to the same validation as everyone else. The Origin's host is
 * compared with the Host the request was sent to, which is what the browser addressed;
 * `request.url` is not used because the server may see itself under another name (such as
 * 0.0.0.0 inside a container).
 *
 * @param request - The incoming request.
 * @returns False when the request plainly comes from another site.
 */
export function sameSite(request: Request): boolean {
  // Modern browsers also say outright when a request crosses sites.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (origin === null) return true;
  const host = request.headers.get('host');
  try {
    return host !== null && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * True when the request says its body is JSON. A JSON content type also means a cross-site
 * page cannot post without a CORS preflight, which these endpoints never grant.
 *
 * @param request - The incoming request.
 */
export function isJson(request: Request): boolean {
  return /^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '');
}

/**
 * True when the declared Content-Length is missing or within `limit`. The declared length is
 * only a claim (a chunked request has none), so {@link readLimited} checks again while reading.
 *
 * @param request - The incoming request.
 * @param limit - The largest body accepted, in bytes.
 */
export function declaredWithin(request: Request, limit: number): boolean {
  const declared = request.headers.get('content-length');
  return declared === null || (/^\d+$/.test(declared) && Number(declared) <= limit);
}

/**
 * Reads the request body as UTF-8 text, giving up once it is longer than `limit` bytes.
 *
 * @param request - The incoming request.
 * @param limit - The largest body accepted, in bytes.
 * @returns The text, or null when the body is too large.
 */
export async function readLimited(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Parses a body that must be one JSON object.
 *
 * @param text - The body text.
 * @returns The object, or the reason it was refused.
 */
export function parseJsonObject(
  text: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; reason: string } {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'The body is not valid JSON.' };
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, reason: 'The body must be a JSON object.' };
  }
  return { ok: true, value: body as Record<string, unknown> };
}

/**
 * A JSON answer that must never be cached.
 *
 * @param status - The HTTP status.
 * @param body - The JSON body.
 */
export function reply(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: noStore });
}

/**
 * The answer for a visitor past their limit: 429, with the wait in `Retry-After` as well.
 *
 * @param waitSeconds - Seconds until the visitor may try again.
 * @returns The response, never cached.
 */
export function replyLimited(waitSeconds: number): Response {
  const response = reply(429, { status: 'limited', waitSeconds });
  response.headers.set('Retry-After', String(waitSeconds));
  return response;
}

/**
 * Who is asking, for per-visitor limits. Cloudflare sets `CF-Connecting-IP` on every request it
 * passes on, replacing whatever the visitor sent, and the origin only admits Cloudflare. Without
 * it, as on a local server, everyone counts as one visitor.
 *
 * An IPv6 visitor is named by their /64 network: one connection is usually given a whole /64, so
 * counting single addresses would let one visitor pass for any number of them.
 *
 * @param request - The incoming request, or anything else that carries its headers.
 * @returns The visitor's IPv4 address or IPv6 /64 network, or `unknown`.
 */
export function visitorOf(request: { headers: Pick<Headers, 'get'> }): string {
  const header = request.headers.get('cf-connecting-ip') ?? '';
  if (!isIP(header)) return 'unknown';
  // An IPv4 address written as IPv6 (::ffff:192.0.2.1) becomes plain IPv4.
  const address = ipaddr.process(header);
  if (address.kind() === 'ipv4') return address.toString();
  return `${ipaddr.IPv6.networkAddressFromCIDR(`${address.toString()}/64`).toString()}/64`;
}
