/**
 * `POST /api/contact`: the contact form's endpoint. The browser posts JSON here; the server
 * validates it again with the same rules and hands a valid message to delivery.
 *
 * @packageDocumentation
 */

import { contactFields } from '@/lib/contact/schema';
import type { ContactField } from '@/lib/contact/schema';
import { submitContact } from '@/lib/contact/submit';
import {
  declaredWithin,
  isJson,
  parseJsonObject,
  readLimited,
  reply,
  replyLimited,
  sameSite,
  visitorOf,
} from '@/lib/http';

/** The largest request body accepted, in bytes. A full form is under 30 KB even in emoji. */
export const maxBodyBytes = 32 * 1024;

/**
 * Handles one submission.
 *
 * Checks, in order: the request comes from this site's own pages when the browser says where
 * it comes from (Origin and Sec-Fetch-Site), the body is JSON (a JSON content type also means a cross-site page
 * cannot post here without a CORS preflight, which this endpoint never grants), the body is
 * not too large, and it is a JSON object. Then the shared validation and
 * the per-visitor limit run.
 *
 * @param request - The incoming request.
 * @returns 200 sent, 422 with field errors, 429 past the visitor's limit, or 400, 403, 413, 415 or 500 with a short reason.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return reply(403, { status: 'forbidden' });

  if (!isJson(request)) {
    return reply(415, { status: 'unsupported', reason: 'Send the form as application/json.' });
  }

  if (!declaredWithin(request, maxBodyBytes)) return reply(413, { status: 'too-large' });
  // The declared length is only a claim (a chunked request has none), so the body is read in
  // pieces and reading stops as soon as it passes the limit.
  const text = await readLimited(request, maxBodyBytes);
  if (text === null) return reply(413, { status: 'too-large' });

  const body = parseJsonObject(text);
  if (!body.ok) return reply(400, { status: 'bad-request', reason: body.reason });

  // Only the known fields are read; anything else in the body is ignored. A missing optional
  // job link counts as empty; any other missing field fails validation as empty.
  const fields = body.value;
  const input = Object.fromEntries(
    contactFields.map((field) => [field, Object.hasOwn(fields, field) ? fields[field] : '']),
  ) as Record<ContactField, unknown>;

  const result = await submitContact(input, visitorOf(request));
  switch (result.status) {
    case 'sent':
      return reply(200, result);
    case 'invalid':
      return reply(422, result);
    case 'limited':
      return replyLimited(result.waitSeconds);
    default:
      return reply(500, result);
  }
}
