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
 * hands a valid one to delivery. A delivery error is logged on the server and reported to the
 * visitor only as "failed", so no internal detail leaks.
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
    console.error('Contact delivery failed', error);
    return { status: 'failed' };
  }
}
