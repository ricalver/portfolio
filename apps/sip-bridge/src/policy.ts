/**
 * What a browser may send through the bridge: one call to the IVR, and the requests that go
 * with it. Everything Asterisk sends back is passed on unchanged.
 *
 * @packageDocumentation
 */

import { inDialog, parseSip, replyTo, header, uriUser } from './sip.ts';

/** What to do with one message from the browser. */
export type Verdict =
  | { readonly forward: true }
  | { readonly forward: false; readonly reply: string | null; readonly reason: string };

/**
 * Requests a browser may send. INVITE starts the call (or renews its media inside it), ACK,
 * CANCEL and BYE belong to it. No REGISTER: the phone only calls out. No INFO: DTMF travels in
 * the audio (RFC 4733).
 */
export const allowedMethods: ReadonlySet<string> = new Set(['INVITE', 'ACK', 'CANCEL', 'BYE']);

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

  /**
   * Decides whether to forward a message the browser sent.
   *
   * @param text - The message.
   * @returns Forward it, or drop it, with the bridge's own SIP answer when it was a request
   * that expects one (an ACK never does).
   */
  check(text: string): Verdict {
    const message = parseSip(text);
    if (!message) return { forward: false, reply: null, reason: 'not SIP' };
    if (message.kind === 'response') return { forward: true };

    const refuse = (status: number, phrase: string, reason: string): Verdict => ({
      forward: false,
      reply: message.method === 'ACK' ? null : replyTo(message, status, phrase),
      reason,
    });
    if (!allowedMethods.has(message.method)) {
      return refuse(405, 'Method Not Allowed', `method ${message.method}`);
    }
    const callId = header(message, 'call-id') ?? '';
    if (message.method === 'INVITE' && !inDialog(message)) {
      if (this.#callId !== null && callId !== this.#callId) {
        return refuse(486, 'Busy Here', 'second call');
      }
      if (uriUser(message.uri) !== this.#extension) {
        return refuse(403, 'Forbidden', `extension ${uriUser(message.uri) ?? 'none'}`);
      }
      this.#callId = callId;
      return { forward: true };
    }
    // ACK, CANCEL, BYE and re-INVITEs must belong to the call this connection started.
    if (this.#callId === null || callId !== this.#callId) {
      return refuse(481, 'Call/Transaction Does Not Exist', 'not this call');
    }
    return { forward: true };
  }
}
