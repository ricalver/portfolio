/**
 * The boundary between the phone and a SIP library. The core and the UI talk only to this
 * interface, so JsSIP (ADR 0024) can be swapped for another stack or a fake in tests.
 *
 * @packageDocumentation
 */

/** Short-lived SIP credentials, fetched from the host app just before connecting. */
export interface SipCredentials {
  /** SIP URI to register or call as, such as `sip:visitor-1234@example.com`. */
  readonly uri: string;
  /** Password for digest auth. Expires within minutes. */
  readonly password: string;
}

/** Where and how the phone connects. The host app supplies all of it. */
export interface WebPhoneConfig {
  /** Secure WebSocket URL of the SIP server or bridge, such as `wss://example.com/sip`. */
  readonly webSocketUrl: string;
  /** STUN and TURN servers handed to the browser's `RTCPeerConnection`. */
  readonly iceServers: readonly RTCIceServer[];
  /** Fetches fresh credentials for each connection. */
  readonly getCredentials: () => Promise<SipCredentials>;
}

/** Events an adapter reports back to the phone. */
export type SipAdapterEvent =
  | { readonly type: 'connected' }
  | { readonly type: 'disconnected'; readonly reason: string }
  | { readonly type: 'progress' }
  | { readonly type: 'answered'; readonly remoteStream: MediaStream }
  | { readonly type: 'ended'; readonly reason: string }
  | { readonly type: 'failed'; readonly reason: string };

/** What a SIP library adapter must provide. */
export interface SipAdapter {
  /** Opens the WebSocket and authenticates. Resolves once the server accepts. */
  connect(config: WebPhoneConfig): Promise<void>;
  /** Places an audio call to `target`, such as `sip:ivr@example.com`. */
  call(target: string): void;
  /** Sends one DTMF digit (`0`-`9`, `*`, `#`) on the active call. */
  sendDtmf(digit: string): void;
  /** Mutes or unmutes the microphone on the active call. */
  setMuted(muted: boolean): void;
  /** Ends the active call, if there is one. */
  hangUp(): void;
  /** Closes the connection and releases the microphone. */
  disconnect(): void;
  /** Subscribes to adapter events. Returns a function that unsubscribes. */
  subscribe(listener: (event: SipAdapterEvent) => void): () => void;
}
