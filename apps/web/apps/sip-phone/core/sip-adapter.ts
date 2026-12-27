/**
 * The boundary between the phone and a SIP library. The core and the UI talk only to this
 * interface, so JsSIP (ADR 0024) can be swapped for another stack or a fake in tests.
 *
 * @packageDocumentation
 */

import type { CallProblem } from './call-state';

/** Everything one call needs. The host app makes a fresh one for every call. */
export interface PhoneSession {
  /** WebSocket URL of the SIP server or bridge, credentials included, such as `wss://…?token=…`. */
  readonly webSocketUrl: string;
  /** STUN and TURN servers handed to the browser's `RTCPeerConnection`. */
  readonly iceServers: readonly RTCIceServer[];
  /** Only relay candidates when true, so the audio never tries a direct path. */
  readonly relayOnly: boolean;
  /**
   * True when the browser connects straight to the far end's own server rather than the host
   * app's bridge. A WebSocket that never opens then means the far end takes no WebRTC calls.
   */
  readonly direct?: boolean;
  /**
   * True when the bridge was asked for its copy of its own leg (ADR 0042): JSON frames that
   * say what it forwarded to the server and what it refused. The adapter takes them out of the
   * SIP it hands its library and reports them as traffic.
   */
  readonly bridgeCopies?: boolean;
  /** SIP URI to call, such as `sip:ivr@example.com`. */
  readonly target: string;
  /**
   * True when the far end is an app that calls back on the same connection once its call ends,
   * such as the site's call return app (ADR 0044). The adapter then waits for that callback.
   */
  readonly callsBack?: boolean;
  /**
   * For an app that calls back: the seconds the visitor wants it to wait, sent with the call as
   * `X-Callback-Delay`. The server may hold it to a range of its own.
   */
  readonly callbackDelaySeconds?: number;
}

/** Where the phone gets its sessions. The host app supplies it. */
export interface WebPhoneConfig {
  /**
   * Makes the session for a call to `target`, such as by fetching a call token. Throws a
   * {@link PhoneError} to say why there can't be one, such as `bad-address` for text that
   * isn't a SIP address.
   */
  readonly getSession: (target: string) => Promise<PhoneSession>;
}

/** A failure the phone can explain to the visitor, thrown by `getSession` or an adapter. */
export class PhoneError extends Error {
  /** What went wrong, in the phone's terms. */
  readonly problem: CallProblem;
  /** Seconds until another call may work, when known. */
  readonly retryAfterSeconds: number | undefined;

  /**
   * @param problem - What went wrong.
   * @param retryAfterSeconds - Seconds until another call may work, when known.
   */
  constructor(problem: CallProblem, retryAfterSeconds?: number) {
    super(`call failed: ${problem}`);
    this.name = 'PhoneError';
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Which microphone to ask for. */
export interface MicrophoneChoice {
  /** A `deviceId` from `navigator.mediaDevices.enumerateDevices()`; the default when left out. */
  readonly deviceId?: string;
  /**
   * True to call without a microphone: the browser isn't asked, and the call sends silence, so
   * the far end still gets an audio stream and the dial pad's keys.
   */
  readonly none?: boolean;
  /**
   * True to call with silence if the browser refuses the microphone, instead of failing. The
   * phone's hook does this, by asking again with `none`; adapters can ignore it.
   */
  readonly orSilence?: boolean;
}

/** Events an adapter reports back to the phone. */
export type SipAdapterEvent =
  /** Connected, and the call is placed. */
  | { readonly type: 'connected' }
  /** The far end is ringing or otherwise making progress. */
  | { readonly type: 'progress' }
  /** Answered: `remoteStream` carries the far end's audio. */
  | { readonly type: 'answered'; readonly remoteStream: MediaStream }
  /** The call is over, hung up by `by`. */
  | { readonly type: 'ended'; readonly by: 'you' | 'them' }
  /**
   * The far end hung up a call that asked for a callback (`callsBack`): the connection stays
   * open, and the callback is due in about `seconds`. `ended` follows if it never comes.
   */
  | { readonly type: 'awaiting-callback'; readonly seconds: number }
  /** The callback is ringing: `answer()` takes it, `hangUp()` turns it down. */
  | { readonly type: 'incoming' }
  /** The call could not be placed, or was cut off. */
  | { readonly type: 'failed'; readonly problem: CallProblem };

/** One SIP message the adapter sent or received over its WebSocket, as text. */
export interface SipTraffic {
  /**
   * Which way it went: `sent` by the browser, or `received` from the bridge or server. With
   * the bridge's copy, also `forwarded`, what the bridge sent the server for the browser's last
   * message, or `refused`, when the bridge kept that message back.
   */
  readonly direction: 'sent' | 'received' | 'forwarded' | 'refused';
  /** The whole message, start line, headers and body; empty for `refused`. */
  readonly text: string;
  /** For `refused`, the status code of the bridge's own answer, if it sent one. */
  readonly status?: number;
}

/** What a SIP library adapter must provide. Each adapter object carries at most one call. */
export interface SipAdapter {
  /**
   * Asks the browser for the microphone, the one `choice` names or else the default. Resolves
   * with its stream once it is granted, so the UI can show its level; rejects with a
   * {@link PhoneError} (`microphone-blocked`, `no-microphone`) when it isn't.
   */
  requestMicrophone(choice?: MicrophoneChoice): Promise<MediaStream>;
  /** Connects with `session` and places its call. Progress arrives as events. */
  start(session: PhoneSession): void;
  /** Sends one DTMF digit (`0`-`9`, `*`, `#`, `A`-`D`) on the call. */
  sendDtmf(digit: string): void;
  /** Mutes or unmutes the microphone on the call. */
  setMuted(muted: boolean): void;
  /**
   * Ends the call, or stops it being placed. While a callback is due or ringing, gives up on
   * it or turns it down. An `ended` event follows.
   */
  hangUp(): void;
  /**
   * Answers the ringing callback with the microphone asked for last (`requestMicrophone`).
   * Optional: an adapter without it takes no callbacks.
   */
  answer?(): void;
  /** Drops the connection and releases the microphone, without any more events. */
  close(): void;
  /** Subscribes to adapter events. Returns a function that unsubscribes. */
  subscribe(listener: (event: SipAdapterEvent) => void): () => void;
  /**
   * Subscribes to the SIP messages of the call, for its log. Optional: without it, calls get
   * no log. Returns a function that unsubscribes.
   */
  subscribeTraffic?(listener: (traffic: SipTraffic) => void): () => void;
}
