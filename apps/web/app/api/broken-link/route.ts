/**
 * `POST /api/broken-link`: the 404 page's "Tell me about a broken link" button posts the
 * missing address and the referring page here, and the owner gets an email.
 *
 * @packageDocumentation
 */

import { parseBrokenLink, reportDelivery } from '@/lib/broken-link/report';
import { declaredWithin, isJson, parseJsonObject, readLimited, reply, sameSite } from '@/lib/http';

/** The largest request body accepted, in bytes: two 2,048-character addresses and some room. */
export const maxReportBytes = 8 * 1024;

/**
 * Handles one report, with the same request checks as the contact endpoint: same site, JSON,
 * small, one object. Then the path and referrer are checked and the report is emailed.
 *
 * @param request - The incoming request.
 * @returns 200 sent, 422 invalid, or 400, 403, 413, 415 or 500 with a short reason.
 */
export async function POST(request: Request): Promise<Response> {
  if (!sameSite(request)) return reply(403, { status: 'forbidden' });
  if (!isJson(request)) {
    return reply(415, { status: 'unsupported', reason: 'Send the report as application/json.' });
  }
  if (!declaredWithin(request, maxReportBytes)) return reply(413, { status: 'too-large' });
  const text = await readLimited(request, maxReportBytes);
  if (text === null) return reply(413, { status: 'too-large' });

  const body = parseJsonObject(text);
  if (!body.ok) return reply(400, { status: 'bad-request', reason: body.reason });

  const report = parseBrokenLink({ path: body.value.path, referrer: body.value.referrer });
  if (report === null) return reply(422, { status: 'invalid' });

  try {
    await reportDelivery.send(report);
    return reply(200, { status: 'sent' });
  } catch (error) {
    // Only the error's name, as for contact mail.
    console.error('Broken-link report failed:', error instanceof Error ? error.name : 'unknown');
    return reply(500, { status: 'failed' });
  }
}
