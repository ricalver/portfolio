/**
 * Where a contact message goes once it is valid.
 *
 * @packageDocumentation
 */

import type { ContactInput } from './schema';

/** Sends a validated contact message to the owner. */
export interface Delivery {
  /**
   * Delivers one message.
   *
   * @param message - A message that has already passed `parseContact`.
   * @throws When delivery fails; the caller reports a failure to the visitor.
   */
  send(message: ContactInput): Promise<void>;
}

/**
 * Stub: accepts a valid message and drops it, so nothing leaves the server yet. Sending the
 * email (with spam checks, a submission log and an SES adapter behind this interface) comes
 * once the owner approves the AWS side.
 */
export const delivery: Delivery = {
  async send() {},
};
