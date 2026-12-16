/**
 * The one path every contact submission takes on the server, whether it arrives at the
 * `/api/contact` endpoint or through the no-JavaScript form post.
 *
 * @packageDocumentation
 */

import { delivery } from './deliver';
import { parseContact } from './schema';
import type { ContactField, FieldErrors } from './schema';

/** What happened to one submission. */
export type SubmitResult =
  { status: 'sent' } | { status: 'invalid'; errors: FieldErrors } | { status: 'failed' };

/**
 * Validates a submission with the shared rules, whatever the browser already checked, and
 * hands a valid one to delivery. A delivery error is logged on the server by its name only
 * (no message text, so no personal data reaches the log) and reported to the visitor only as
 * "failed", so no internal detail leaks.
 *
 * Both entry points (the endpoint and the no-JavaScript server action) come through here, so
 * any future rate limit or bot check belongs here, not in only one of them.
 *
 * @param input - The raw field values; anything that is not a string is rejected.
 * @returns Sent, invalid with one error per field, or failed.
 */
export async function submitContact(input: Record<ContactField, unknown>): Promise<SubmitResult> {
  const parsed = parseContact(input);
  if (!parsed.ok) return { status: 'invalid', errors: parsed.errors };
  try {
    await delivery.send(parsed.data);
    return { status: 'sent' };
  } catch (error) {
    // Only the error's name: a mail provider's error text can quote addresses or the message.
    console.error('Contact delivery failed:', error instanceof Error ? error.name : 'unknown');
    return { status: 'failed' };
  }
}
