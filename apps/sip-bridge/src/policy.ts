/**
 * What a browser may send through the bridge: one call to the IVR, and the requests that go
 * with it. Every frame is first read and checked by {@link parseFrame}; the policy only ever
 * sees a checked `SipFrame`, and a forwarded frame is the bridge's own rewrite of it. What
 * Asterisk sends back passes on unchanged once {@link CallPolicy.observe} lets it through.
 *
 * A connection goes `idle` → `calling` → `ended`. Once its call ends (a BYE from either side,
 * or a failure answer to the INVITE), it may only finish that call: the ACK of a failure
 * answer, and its answers to Asterisk. Any other request is refused, even with the same Call-ID.
 *
 * A call to the call return app (ADR 0044) asks for one callback. Once that call ends, the
 * connection waits for it: Asterisk may send one INVITE outside any dialog, carrying the
 * `X-Callback-Id` the bridge gave the app's call, which starts the callback and takes the
 * connection back to `calling`. No other request from Asterisk reaches
 * the browser unless it belongs to a call the connection already has, so Asterisk can never
 * ring a browser that didn't ask, ring it twice, or ring it during a call. The bridge closes a
 * waiting connection when the callback is late.
 *
 * Nothing is forwarded twice. A WebSocket is a reliable transport, so a browser never
 * retransmits a request (RFC 3261 sections 17.1.1.2 and 17.1.2.2); a repeated INVITE or BYE
 * is refused rather than passed on.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';
import { callbackSettings } from '@portfolio/config/voice';
import { parseFrame, readAsterisk, replyTo, serializeFrame } from './sip.ts';
import type { SipHeader, Transaction } from './sip.ts';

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
      /** The answer's status code, such as 403; left out with the answer. */
      readonly status?: number;
      /** Why, for the log. */
      readonly reason: string;
    };

/** What to do with one frame from Asterisk. */
export type AsteriskVerdict =
  | { readonly forward: true }
  | {
      readonly forward: false;
      /** The bridge's own answer to Asterisk's request; left out when there is none to send. */
      readonly reply?: string;
      /** Why, for the log. */
      readonly reason: string;
    };

/** Where a connection's one call is. */
export type CallState = 'idle' | 'calling' | 'ended';

/** The call return app's extension and the delays the bridge allows (`config/voice.json`). */
export interface CallbackRules {
  /** The app's extension. */
  readonly extension: string;
  /** The shortest delay, in seconds. */
  readonly minDelaySeconds: number;
  /** The longest delay, in seconds. */
  readonly maxDelaySeconds: number;
  /** The delay when the browser names none. */
  readonly defaultDelaySeconds: number;
}

const phrases: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  403: 'Forbidden',
  405: 'Method Not Allowed',
  481: 'Call/Transaction Does Not Exist',
  486: 'Busy Here',
};

/** One call on the connection: the browser's own, or the callback Asterisk placed. */
interface Call {
  readonly callId: string;
  /** Its first INVITE's CSeq number. */
  readonly inviteSeq: number;
  /** True for the callback, where Asterisk sent the INVITE. */
  readonly inbound: boolean;
}

/** The connection's callback, from the call return app's call until it is used. */
type Callback =
  | {
      /** `due` once Asterisk has hung up the app's call, so the callback is on its way. */
      readonly phase: 'asked' | 'due';
      readonly delaySeconds: number;
      /** A random id the bridge sends with the app's call, which the callback must bring back. */
      readonly id: string;
    }
  | { readonly phase: 'used' };

/**
 * One browser connection's policy. It allows a single call, to the IVR extension or the call
 * return app, and for the app, the one callback.
 */
export class CallPolicy {
  readonly #extension: string;
  readonly #callbackRules: CallbackRules;
  #state: CallState = 'idle';
  /** The call now, or the last one. */
  #call?: Call;
  /** Every call the connection has carried, by Call-ID. */
  readonly #callIds = new Set<string>();
  #callback?: Callback;
  /** The requests already forwarded, by Call-ID, method and CSeq number. */
  readonly #sent = new Set<string>();

  /**
   * @param extension - The IVR's extension, which the browser may call.
   * @param callback - The call return app, which the browser may also call.
   */
  constructor(extension: string, callback: CallbackRules = callbackSettings) {
    this.#extension = extension;
    this.#callbackRules = callback;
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
   * The delay, in seconds, before the callback this connection waits for: set once Asterisk has
   * hung up the call to the call return app and until the callback comes. A call the browser
   * ended, cancelled or had refused gets no callback.
   */
  get awaitingCallback(): number | undefined {
    const callback = this.#callback;
    return this.#state === 'ended' && callback?.phase === 'due' ? callback.delaySeconds : undefined;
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
    if (frame.kind === 'response') {
      // Only answers to Asterisk's requests in this connection's calls, such as a 200 to its BYE.
      if (!this.#callIds.has(frame.callId)) {
        return refuse(undefined, 481, 'response outside the call');
      }
      // Asterisk would call the address in a redirect, which the visitor picks.
      if (frame.status >= 300 && frame.status < 400) {
        return refuse(undefined, 403, 'redirect');
      }
      // The browser turned the callback down (a 486 or 603), or Asterisk gave up on it (487).
      if (
        call?.inbound === true &&
        frame.callId === call.callId &&
        frame.status >= 300 &&
        frame.cseq.method === 'INVITE' &&
        frame.cseq.seq === call.inviteSeq
      ) {
        this.#state = 'ended';
      }
      return { forward: true, text: serializeFrame(frame) };
    }

    const answer = (status: number, reason: string): Verdict =>
      refuse(parsed.transaction, status, reason);

    if (this.#state === 'ended' && frame.method !== 'ACK') return answer(403, 'call ended');
    if (frame.method === 'INVITE' && frame.toTag === undefined) {
      if (call) {
        // No retransmissions over a WebSocket: any INVITE outside the dialog is a new call.
        return frame.callId === call.callId
          ? answer(400, 'repeated INVITE')
          : answer(486, 'second call');
      }
      const rules = this.#callbackRules;
      const callsBack = frame.user === rules.extension;
      if (frame.user !== this.#extension && !callsBack) {
        return answer(403, `extension ${frame.user ?? 'none'}`);
      }
      this.#start({ callId: frame.callId, inviteSeq: frame.cseq.seq, inbound: false });
      this.#sent.add(`${frame.callId} INVITE ${frame.cseq.seq}`);
      // Only the bridge's own callback headers reach Asterisk, and only on a call to the app.
      const headers: SipHeader[] = frame.headers.filter(({ name }) => name !== 'X-Callback-Delay');
      if (callsBack) {
        const callback = {
          phase: 'asked',
          delaySeconds: clampDelay(frame.headers, rules),
          id: randomUUID(),
        } as const;
        this.#callback = callback;
        headers.push(
          { name: 'X-Callback-Delay', value: String(callback.delaySeconds) },
          { name: 'X-Callback-Id', value: callback.id },
        );
      }
      return { forward: true, text: serializeFrame({ ...frame, headers }) };
    }
    // ACK, CANCEL, BYE and re-INVITEs must belong to the call this connection has now.
    if (!call || frame.callId !== call.callId) return answer(481, 'not this call');
    // Each request goes once; an ACK shares its INVITE's CSeq, so it isn't counted.
    const request = `${frame.callId} ${frame.method} ${frame.cseq.seq}`;
    if (frame.method !== 'ACK') {
      if (this.#sent.has(request)) return answer(400, 'repeated request');
      this.#sent.add(request);
    }
    if (frame.method === 'BYE') this.#state = 'ended';
    return { forward: true, text: serializeFrame(frame) };
  }

  /**
   * Decides whether a frame Asterisk sent may reach the browser, and watches it to see the call
   * end: a BYE, or a failure answer (300 or more) to the call's first INVITE. Only its BYE on
   * the call to the call return app makes the callback due, even after the browser's own BYE,
   * since the two can cross. Asterisk's
   * requests must belong to one of this connection's calls, except the one callback INVITE of
   * a connection that waits for it.
   *
   * @param text - The frame from Asterisk.
   * @returns Forward it unchanged, or drop it, with the bridge's own answer to Asterisk when
   * the request can be answered.
   */
  observe(text: string): AsteriskVerdict {
    const message = readAsterisk(text);
    if (message.kind === 'other') return { forward: true };
    if (message.kind === 'request' && !this.#callIds.has(message.callId)) {
      const refuseAsterisk = (status: number, reason: string): AsteriskVerdict =>
        message.transaction === undefined || message.method === 'ACK'
          ? { forward: false, reason }
          : {
              forward: false,
              reply: replyTo(message.transaction, status, phrases[status] ?? 'Error'),
              reason,
            };
      if (message.method !== 'INVITE' || message.inDialog || message.seq === undefined) {
        return refuseAsterisk(481, `asterisk ${message.method} outside the calls`);
      }
      if (this.awaitingCallback === undefined) {
        return refuseAsterisk(this.#state === 'ended' ? 403 : 486, 'callback not awaited');
      }
      const callback = this.#callback;
      if (callback?.phase !== 'due' || message.callbackId !== callback.id) {
        return refuseAsterisk(403, 'callback for another connection');
      }
      this.#callback = { phase: 'used' };
      this.#start({ callId: message.callId, inviteSeq: message.seq, inbound: true });
      return { forward: true };
    }
    if (!this.#callIds.has(message.callId)) return { forward: false, reason: 'not this call' };
    const call = this.#call;
    if (!call || message.callId !== call.callId) return { forward: true };
    const failed =
      !call.inbound &&
      message.kind === 'response' &&
      message.status >= 300 &&
      message.cseq.method === 'INVITE' &&
      message.cseq.seq === call.inviteSeq;
    const hungUp = message.kind === 'request' && message.method === 'BYE';
    if (failed || hungUp) this.#state = 'ended';
    if (hungUp && !call.inbound && this.#callback?.phase === 'asked') {
      this.#callback = { ...this.#callback, phase: 'due' };
    }
    return { forward: true };
  }

  #start(call: Call): void {
    this.#call = call;
    this.#callIds.add(call.callId);
    this.#state = 'calling';
  }
}

/** The delay the browser asked for, as a whole number of seconds within the rules' range. */
function clampDelay(headers: readonly SipHeader[], rules: CallbackRules): number {
  const asked = headers.find(({ name }) => name === 'X-Callback-Delay')?.value;
  const seconds = asked === undefined ? rules.defaultDelaySeconds : Number(asked);
  return Math.min(rules.maxDelaySeconds, Math.max(rules.minDelaySeconds, seconds));
}

function refuse(transaction: Transaction | undefined, status: number, reason: string): Verdict {
  // An ACK is never answered (RFC 3261 section 17.1.1.3).
  if (!transaction || transaction.method === 'ACK') return { forward: false, reason };
  return {
    forward: false,
    reply: replyTo(transaction, status, phrases[status] ?? 'Error'),
    status,
    reason,
  };
}
