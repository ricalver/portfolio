/**
 * What a browser may send through the bridge: one call to the IVR, and the requests that go
 * with it. Every frame is first read and checked by {@link parseFrame}; the policy only ever
 * sees a checked `SipFrame`, and a forwarded frame is the bridge's own rewrite of it. What
 * Asterisk sends back passes on unchanged, but the policy watches it to see the call end.
 *
 * A connection goes `idle` → `calling` → `ended`. Once its call ends (a BYE from either side,
 * or a failure answer to the INVITE), it may only finish that call: ACK, BYE, CANCEL and
 * answers to Asterisk. A new INVITE is refused, even with the same Call-ID.
 *
 * @packageDocumentation
 */

import { parseFrame, readAsterisk, replyTo, serializeFrame } from './sip.ts';
import type { Transaction } from './sip.ts';

/** What to do with one frame from the browser. */
export type Verdict =
  | {
      readonly forward: true;
      /** The checked frame, rebuilt; this is what goes to Asterisk. */
      readonly text: string;
    }
  | {
      readonly forward: false;
      /** The bridge's own SIP answer; left out when there is none to send. */
      readonly reply?: string;
      /** Why, for the log. */
      readonly reason: string;
    };

/** Where a connection's one call is. */
export type CallState = 'idle' | 'calling' | 'ended';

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
  #state: CallState = 'idle';
  /** The call's Call-ID and its first INVITE's CSeq number, once it starts. */
  #call?: { readonly callId: string; readonly inviteSeq: number };

  /**
   * @param extension - The only extension the browser may call.
   */
  constructor(extension: string) {
    this.#extension = extension;
  }

  /** Where this connection's call is. */
  get state(): CallState {
    return this.#state;
  }

  /** Whether this connection has started its call (it may have ended since). */
  get calling(): boolean {
    return this.#state !== 'idle';
  }

  /**
   * Decides whether to forward a frame the browser sent.
   *
   * @param text - The frame.
   * @returns Forward the rebuilt frame, or drop it, with the bridge's own SIP answer when the
   * request can be answered.
   */
  check(text: string): Verdict {
    const parsed = parseFrame(text);
    if (!parsed.ok) return refuse(parsed.transaction, parsed.status, parsed.reason);
    const { frame } = parsed;
    const call = this.#call;
    const forward: Verdict = { forward: true, text: serializeFrame(frame) };
    if (frame.kind === 'response') {
      // Only answers to Asterisk's requests in this call, such as a 200 to its BYE.
      return call && frame.callId === call.callId
        ? forward
        : refuse(undefined, 481, 'response outside the call');
    }

    const answer = (status: number, reason: string): Verdict =>
      refuse(parsed.transaction, status, reason);

    if (frame.method === 'INVITE') {
      if (this.#state === 'ended') return answer(403, 'call ended');
      if (frame.toTag === undefined) {
        if (call) {
          if (frame.callId !== call.callId) return answer(486, 'second call');
          // A retransmission repeats the first CSeq; anything else is a new call in disguise.
          if (frame.cseq.seq !== call.inviteSeq) return answer(400, 'new INVITE in the call');
          return forward;
        }
        if (frame.user !== this.#extension) {
          return answer(403, `extension ${frame.user ?? 'none'}`);
        }
        this.#call = { callId: frame.callId, inviteSeq: frame.cseq.seq };
        this.#state = 'calling';
        return forward;
      }
    }
    // ACK, CANCEL, BYE and re-INVITEs must belong to the call this connection started.
    if (!call || frame.callId !== call.callId) return answer(481, 'not this call');
    if (frame.method === 'BYE') this.#state = 'ended';
    return forward;
  }

  /**
   * Watches a frame Asterisk sent to the browser, to see the call end: a BYE, or a failure
   * answer (300 or more) to the call's first INVITE.
   *
   * @param text - The frame from Asterisk.
   */
  observe(text: string): void {
    const call = this.#call;
    if (!call) return;
    const message = readAsterisk(text);
    if (message.kind === 'other' || message.callId !== call.callId) return;
    const failed =
      message.kind === 'response' &&
      message.status >= 300 &&
      message.cseq.method === 'INVITE' &&
      message.cseq.seq === call.inviteSeq;
    if (failed || (message.kind === 'request' && message.method === 'BYE')) {
      this.#state = 'ended';
    }
  }
}

function refuse(transaction: Transaction | undefined, status: number, reason: string): Verdict {
  // An ACK is never answered (RFC 3261 section 17.1.1.3).
  if (!transaction || transaction.method === 'ACK') return { forward: false, reason };
  return {
    forward: false,
    reply: replyTo(transaction, status, phrases[status] ?? 'Error'),
    reason,
  };
}
