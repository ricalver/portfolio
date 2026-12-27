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
  /** The CSeq number; 1 by default. */
  readonly cseq?: number;
  /** An SDP body; Content-Type and Content-Length are set for it. */
  readonly body?: string;
}

/**
 * Builds a SIP response from the browser, such as its 200 to Asterisk's BYE.
 *
 * @param status - The status line after `SIP/2.0`, such as `200 OK`.
 * @param callId - The Call-ID.
 * @returns The message text.
 */
export function sipResponse(status: string, callId = 'call-1'): string {
  return [
    `SIP/2.0 ${status}`,
    'Via: SIP/2.0/WS asterisk.invalid;branch=z9hG4bK2',
    'To: <sip:browser@bridge.invalid>;tag=caller',
    'From: <sip:ivr@bridge.invalid>;tag=ast',
    `Call-ID: ${callId}`,
    'CSeq: 2 BYE',
    'Content-Length: 0',
    '',
    '',
  ].join('\r\n');
}

/**
 * Builds a SIP request as a browser would send it over WebSocket.
 *
 * @param method - The method, such as INVITE.
 * @param options - The callee, Call-ID and To tag.
 * @returns The message text.
 */
export function sipRequest(method: string, options: RequestOptions = {}): string {
  const { user = 'ivr', callId = 'call-1', toTag, cseq = 1, body = '' } = options;
  return [
    `${method} sip:${user}@bridge.invalid SIP/2.0`,
    'Via: SIP/2.0/WSS abc.invalid;branch=z9hG4bK1',
    'Max-Forwards: 69',
    `To: <sip:${user}@bridge.invalid>${toTag ? `;tag=${toTag}` : ''}`,
    'From: <sip:browser@bridge.invalid>;tag=caller',
    `Call-ID: ${callId}`,
    `CSeq: ${cseq} ${method}`,
    ...(body ? ['Content-Type: application/sdp'] : []),
    `Content-Length: ${Buffer.byteLength(body, 'utf8')}`,
    '',
    body,
  ].join('\r\n');
}

/**
 * INVITEs that try to pass for part of `call-1`, the call {@link sipRequest} starts, so that one
 * call token would place a second call. All have its Call-ID. The first two repeat its CSeq
 * number, like a retransmission; the last has the next one, like a re-INVITE.
 */
export const disguisedInvites: ReadonlyArray<readonly [name: string, text: string]> = [
  ['the same callee with a new From tag', withNewFromTag(sipRequest('INVITE'))],
  ['another extension with a new From tag', withNewFromTag(sipRequest('INVITE', { user: '911' }))],
  [
    "another extension with a tag in the To header's URI",
    sipRequest('INVITE', { user: '911', cseq: 2 }).replace(
      'To: <sip:911@bridge.invalid>',
      'To: <sip:911@bridge.invalid;tag=ast>',
    ),
  ],
];

function withNewFromTag(invite: string): string {
  return invite.replace(';tag=caller', ';tag=second');
}

/** Options for {@link asteriskRequest}. */
export interface AsteriskRequestOptions {
  /** The Call-ID; `callback-1` by default. */
  readonly callId?: string;
  /** A To tag, for a request inside a dialog. */
  readonly toTag?: string;
  /** The CSeq number; 1 by default. */
  readonly cseq?: number;
  /** An `X-Callback-Id`, which names the connection a callback is for. */
  readonly callbackId?: string;
}

/**
 * Builds a request as Asterisk sends it to a browser, such as the call return app's callback
 * INVITE (ADR 0044).
 *
 * @param method - The method, such as INVITE.
 * @param options - The Call-ID, To tag, CSeq number and callback id.
 * @returns The message text.
 */
export function asteriskRequest(method: string, options: AsteriskRequestOptions = {}): string {
  const { callId = 'callback-1', toTag, cseq = 1, callbackId } = options;
  return [
    `${method} sip:visitor@bridge.invalid;transport=ws SIP/2.0`,
    ...(callbackId === undefined ? [] : [`X-Callback-Id: ${callbackId}`]),
    'Via: SIP/2.0/WS asterisk.invalid:8088;rport;branch=z9hG4bKPj1',
    'From: "Call return" <sip:callback@asterisk.invalid>;tag=ast',
    `To: <sip:visitor@bridge.invalid>${toTag ? `;tag=${toTag}` : ''}`,
    'Contact: <sip:asterisk@asterisk.invalid:8088;transport=ws>',
    `Call-ID: ${callId}`,
    `CSeq: ${cseq} ${method}`,
    'Max-Forwards: 70',
    'Content-Length: 0',
    '',
    '',
  ].join('\r\n');
}

/**
 * Builds the browser's answer to a request {@link asteriskRequest} built, such as its 180 or
 * its 486 to the callback.
 *
 * @param status - The status line after `SIP/2.0`, such as `180 Ringing`.
 * @param options - The request's Call-ID and CSeq number, and its method (INVITE by default).
 * @returns The message text.
 */
export function answerToAsterisk(
  status: string,
  options: AsteriskRequestOptions & { readonly method?: string } = {},
): string {
  const { callId = 'callback-1', cseq = 1, method = 'INVITE' } = options;
  return [
    `SIP/2.0 ${status}`,
    'Via: SIP/2.0/WS asterisk.invalid:8088;rport;branch=z9hG4bKPj1',
    'From: "Call return" <sip:callback@asterisk.invalid>;tag=ast',
    'To: <sip:visitor@bridge.invalid>;tag=visitor',
    `Call-ID: ${callId}`,
    `CSeq: ${cseq} ${method}`,
    'Content-Length: 0',
    '',
    '',
  ].join('\r\n');
}
