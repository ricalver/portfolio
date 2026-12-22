/**
 * The one path every contact submission takes on the server, whether it arrives at the
 * `/api/contact` endpoint or through the no-JavaScript form post.
 *
 * @packageDocumentation
 */

import { delivery } from './deliver';
import { parseContact } from './schema';
import type { ContactField, FieldErrors } from './schema';
import { mailLimit } from '@/lib/visitor-limit';

/** What happened to one submission. */
export type SubmitResult =
  | { status: 'sent' }
  | { status: 'invalid'; errors: FieldErrors }
  | { status: 'limited'; waitSeconds: number }
  | { status: 'failed' };

/** Counts each visitor's messages, whichever entry point they use. */
const limit = mailLimit();

/**
 * Validates a submission with the shared rules, whatever the browser already checked, and
 * hands a valid one to delivery. A delivery error is logged on the server by its name only
 * (no message text, so no personal data reaches the log) and reported to the visitor only as
 * "failed", so no internal detail leaks.
 *
 * Both entry points (the endpoint and the no-JavaScript server action) come through here, so
 * the per-visitor limit is here, and any future bot check belongs here, not in only one of them.
 * The limit counts valid messages only, before delivery, so a visitor past it cannot touch the
 * daily send cap that everyone shares.
 *
 * @param input - The raw field values; anything that is not a string is rejected.
 * @param visitor - Who is sending, from `visitorOf`.
 * @returns Sent, invalid with one error per field, limited with the seconds to wait, or failed.
 */
export async function submitContact(
  input: Record<ContactField, unknown>,
  visitor: string,
): Promise<SubmitResult> {
  const parsed = parseContact(input);
  if (!parsed.ok) return { status: 'invalid', errors: parsed.errors };
  const waitSeconds = await limit.take(visitor);
  if (waitSeconds > 0) return { status: 'limited', waitSeconds };
  try {
    await delivery.send(parsed.data);
    return { status: 'sent' };
  } catch (error) {
    // Only the error's name: a mail provider's error text can quote addresses or the message.
    console.error('Contact delivery failed:', error instanceof Error ? error.name : 'unknown');
    return { status: 'failed' };
  }
}
