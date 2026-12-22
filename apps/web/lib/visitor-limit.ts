/**
 * How many emails one visitor can make the server send, so no single visitor can use up a daily
 * cap that everyone shares.
 *
 * @packageDocumentation
 */

import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';

/** Emails one visitor may send per {@link mailWindowSeconds}, for each form that sends email. */
export const mailsPerVisitor = 5;

/** The window for {@link mailsPerVisitor}, in seconds: a day, starting at the first email. */
export const mailWindowSeconds = 24 * 60 * 60;

/** Counts one visitor's emails and refuses those past the limit. */
export interface VisitorLimit {
  /**
   * Counts one email, before it is sent. A send that then fails still counts, as it does
   * against the daily caps.
   *
   * @param visitor - Who is asking, from `visitorOf`.
   * @returns 0 when the email may go out, or the seconds until the visitor may send again.
   */
  take(visitor: string): Promise<number>;
}

/**
 * Creates a limit with its own count. The count is kept in memory, per server process, and each
 * visitor is forgotten when their window ends.
 *
 * @returns A limit of {@link mailsPerVisitor} emails per {@link mailWindowSeconds}.
 */
export function mailLimit(): VisitorLimit {
  const limiter = new RateLimiterMemory({ points: mailsPerVisitor, duration: mailWindowSeconds });
  return {
    async take(visitor) {
      try {
        await limiter.consume(visitor);
        return 0;
      } catch (refusal) {
        if (!(refusal instanceof RateLimiterRes)) throw refusal;
        return Math.max(1, Math.ceil(refusal.msBeforeNext / 1000));
      }
    },
  };
}
