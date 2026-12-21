/**
 * What a browser may send through the bridge: one call to the IVR, and the requests that go
 * with it. Every frame is first read and checked by {@link parseFrame}; the policy only ever
 * sees a checked `SipFrame`. Everything Asterisk sends back is passed on unchanged.
 *
 * @packageDocumentation
 */

import { parseFrame, replyTo } from './sip.ts';
import type { Transaction } from './sip.ts';

/** What to do with one frame from the browser. */
export type Verdict =
  | { readonly forward: true }
  | {
      readonly forward: false;
      /** The bridge's own SIP answer, or null when there is none to send. */
      readonly reply: string | null;
      /** Why, for the log. */
      readonly reason: string;
    };

const phrases: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  403: 'Forbidden',
  405: 'Method Not Allowed',
  481: 'Call/Transaction Does Not Exist',
  486: 'Busy Here',
};

/** One browser connection's policy. It allows a single call, to the IVR extension only. */
export class CallPolicy {
  readonly #extension: string;
  #callId: string | null = null;

  /**
   * @param extension - The only extension the browser may call.
   */
  constructor(extension: string) {
    this.#extension = extension;
  }

  /** Whether this connection has started its call. */
  get calling(): boolean {
    return this.#callId !== null;
  }

  /**
   * Decides whether to forward a frame the browser sent.
   *
   * @param text - The frame.
   * @returns Forward it unchanged, or drop it, with the bridge's own SIP answer when the
   * request can be answered.
   */
  check(text: string): Verdict {
    const parsed = parseFrame(text);
    if (!parsed.ok) return refuse(parsed.transaction, parsed.status, parsed.reason);
    const { frame } = parsed;
    if (frame.kind === 'response') {
      // Only answers to Asterisk's requests in this call, such as a 200 to its BYE.
      return frame.callId === this.#callId
        ? { forward: true }
        : refuse(null, 481, 'response outside the call');
    }

    const answer = (status: number, reason: string): Verdict =>
      refuse(parsed.transaction, status, reason);

    if (frame.method === 'INVITE' && frame.toTag === null) {
      if (this.#callId !== null && frame.callId !== this.#callId) {
        return answer(486, 'second call');
      }
      if (frame.user !== this.#extension) {
        return answer(403, `extension ${frame.user ?? 'none'}`);
      }
      this.#callId = frame.callId;
      return { forward: true };
    }
    // ACK, CANCEL, BYE and re-INVITEs must belong to the call this connection started.
    if (this.#callId === null || frame.callId !== this.#callId) {
      return answer(481, 'not this call');
    }
    return { forward: true };
  }
}

function refuse(transaction: Transaction | null, status: number, reason: string): Verdict {
  const reply = transaction ? replyTo(transaction, status, phrases[status] ?? 'Error') : null;
  return { forward: false, reply, reason };
}
