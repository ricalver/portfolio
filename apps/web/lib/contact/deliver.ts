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
 * M1a stub: accepts a valid message and drops it. Nothing leaves the server.
 * M1b replaces this with the spam checks, submission log and an SES adapter behind this interface.
 */
export const delivery: Delivery = {
  async send() {},
};
