/**
 * SIP messages for the bridge's tests, shaped like the ones JsSIP sends.
 *
 * @packageDocumentation
 */

/** Options for {@link sipRequest}. */
export interface RequestOptions {
  /** The Request-URI's user. */
  readonly user?: string;
  /** The Call-ID. */
  readonly callId?: string;
  /** A To tag, for a request inside a dialog. */
  readonly toTag?: string;
}

/**
 * Builds a SIP request as a browser would send it over WebSocket.
 *
 * @param method - The method, such as INVITE.
 * @param options - The callee, Call-ID and To tag.
 * @returns The message text.
 */
export function sipRequest(method: string, options: RequestOptions = {}): string {
  const { user = 'ivr', callId = 'call-1', toTag } = options;
  return [
    `${method} sip:${user}@bridge.invalid SIP/2.0`,
    'Via: SIP/2.0/WSS abc.invalid;branch=z9hG4bK1',
    'Max-Forwards: 69',
    `To: <sip:${user}@bridge.invalid>${toTag ? `;tag=${toTag}` : ''}`,
    'From: <sip:browser@bridge.invalid>;tag=caller',
    `Call-ID: ${callId}`,
    `CSeq: 1 ${method}`,
    'Content-Length: 0',
    '',
    '',
  ].join('\r\n');
}
