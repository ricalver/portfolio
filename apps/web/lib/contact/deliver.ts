import type { ContactInput } from './schema';

export interface Delivery {
  send(message: ContactInput): Promise<void>;
}

/**
 * M1a stub: accepts a valid message and drops it. Nothing leaves the server.
 * M1b replaces this with the spam checks, submission log and an SES adapter behind this interface.
 */
export const delivery: Delivery = {
  async send() {},
};
