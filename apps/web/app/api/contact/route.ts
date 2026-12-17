/**
 * `POST /api/contact`: the contact form's endpoint. The browser posts JSON here; the server
 * validates it again with the same rules and hands a valid message to delivery.
 *
 * @packageDocumentation
 */

import { contactFields } from '@/lib/contact/schema';
import type { ContactField } from '@/lib/contact/schema';
import { submitContact } from '@/lib/contact/submit';

/** The largest request body accepted, in bytes. A full form is under 30 KB even in emoji. */
export const maxBodyBytes = 32 * 1024;

/** Every response is about one submission and must never be cached. */
const headers = { 'Cache-Control': 'no-store' };

/**
 * True unless the browser says the request came from another site. Browsers send Origin on
 * every cross-site POST, so a page elsewhere is caught here; a request with no Origin (curl,
 * a script) is let through to the same validation as everyone else. The Origin's host is
 * compared with the Host the request was sent to, which is what the browser addressed;
 * `request.url` is not used because the server may see itself under another name (such as
 * 0.0.0.0 inside a container).
 */
function sameSite(request: Request): boolean {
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
 * Reads the request body as UTF-8 text, giving up once it is longer than `limit` bytes.
 *
 * @returns The text, or null when the body is too large.
 */
async function readLimited(request: Request, limit: number): Promise<string | null> {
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

function reply(status: number, body: unknown): Response {
  return Response.json(body, { status, headers });
}

/**
 * Handles one submission.
 *
 * Checks, in order: the request comes from this site's own pages when the browser says where
 * it comes from (Origin and Sec-Fetch-Site), the body is JSON (a JSON content type also means a cross-site page
 * cannot post here without a CORS preflight, which this endpoint never grants), the body is
 * not too large, and it is a JSON object. Then the shared validation runs.
 *
 * @param request - The incoming request.
 * @returns 200 sent, 422 with field errors, or 400, 403, 413, 415 or 500 with a short reason.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return reply(403, { status: 'forbidden' });

  const type = request.headers.get('content-type') ?? '';
  if (!/^application\/json\s*(;|$)/i.test(type)) {
    return reply(415, { status: 'unsupported', reason: 'Send the form as application/json.' });
  }

  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBodyBytes)) {
    return reply(413, { status: 'too-large' });
  }
  // The declared length is only a claim (a chunked request has none), so the body is read in
  // pieces and reading stops as soon as it passes the limit.
  const text = await readLimited(request, maxBodyBytes);
  if (text === null) return reply(413, { status: 'too-large' });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { status: 'bad-request', reason: 'The body is not valid JSON.' });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return reply(400, { status: 'bad-request', reason: 'The body must be a JSON object.' });
  }

  // Only the known fields are read; anything else in the body is ignored. A missing optional
  // job link counts as empty; any other missing field fails validation as empty.
  const fields = body as Record<string, unknown>;
  const input = Object.fromEntries(
    contactFields.map((field) => [field, Object.hasOwn(fields, field) ? fields[field] : '']),
  ) as Record<ContactField, unknown>;

  const result = await submitContact(input);
  switch (result.status) {
    case 'sent':
      return reply(200, result);
    case 'invalid':
      return reply(422, result);
    default:
      return reply(500, result);
  }
}
