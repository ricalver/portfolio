/**
 * Just enough SIP parsing for the bridge's policy: the start line and a few headers. The bridge
 * forwards messages unchanged, so it never needs a full parser. Popular SIP parsers for Node
 * are unmaintained or tied to a user agent (JsSIP's needs a running UA), so this small one is
 * written here and tested on its own.
 *
 * @packageDocumentation
 */

/** A SIP request: its method, Request-URI and headers. */
export interface SipRequest {
  /** Always `request`. */
  readonly kind: 'request';
  /** The method, such as INVITE, in upper case. */
  readonly method: string;
  /** The Request-URI, such as `sip:ivr@example.invalid`. */
  readonly uri: string;
  /** Header values by lower-case full name; repeated headers keep every value in order. */
  readonly headers: ReadonlyMap<string, readonly string[]>;
}

/** A SIP response. The bridge passes every response on, so only its status is read. */
export interface SipResponse {
  /** Always `response`. */
  readonly kind: 'response';
  /** The status code, such as 200. */
  readonly status: number;
}

/** A parsed SIP message. */
export type SipMessage = SipRequest | SipResponse;

/** Compact header names (RFC 3261 section 7.3.3) for the headers the bridge reads. */
const compactNames: Readonly<Record<string, string>> = {
  i: 'call-id',
  f: 'from',
  t: 'to',
  v: 'via',
  l: 'content-length',
};

const requestLine = /^([A-Za-z]+) (\S+) SIP\/2\.0$/;
const statusLine = /^SIP\/2\.0 (\d{3}) /;

/**
 * Parses the start line and headers of one SIP message. The body is ignored.
 *
 * @param text - One message, as one WebSocket frame carries it (RFC 7118).
 * @returns The message, or null when it is not SIP.
 */
export function parseSip(text: string): SipMessage | null {
  const end = text.indexOf('\r\n\r\n');
  const lines = (end === -1 ? text : text.slice(0, end)).split('\r\n');
  const first = lines[0] ?? '';
  const status = statusLine.exec(first);
  if (status) return { kind: 'response', status: Number(status[1]) };
  const request = requestLine.exec(first);
  if (!request) return null;
  const headers = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const raw = line.slice(0, colon).trim().toLowerCase();
    const name = compactNames[raw] ?? raw;
    const values = headers.get(name) ?? [];
    values.push(line.slice(colon + 1).trim());
    headers.set(name, values);
  }
  return {
    kind: 'request',
    method: (request[1] ?? '').toUpperCase(),
    uri: request[2] ?? '',
    headers,
  };
}

/**
 * Returns the first value of a header.
 *
 * @param request - The request.
 * @param name - The header's full name, in any case.
 */
export function header(request: SipRequest, name: string): string | undefined {
  return request.headers.get(name.toLowerCase())?.[0];
}

/**
 * Returns the user part of a SIP URI, such as `ivr` for `sip:ivr@example.invalid;transport=ws`.
 *
 * @param uri - A `sip:` or `sips:` URI.
 * @returns The user, or null when the URI has none.
 */
export function uriUser(uri: string): string | null {
  const match = /^sips?:([^@;?]+)@/i.exec(uri);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/**
 * True when the request's To header has a tag, which means it belongs to a dialog that already
 * exists rather than starting a new call.
 *
 * @param request - The request.
 */
export function inDialog(request: SipRequest): boolean {
  return /;\s*tag=/i.test(header(request, 'to') ?? '');
}

/**
 * Builds the bridge's own answer to a request it won't forward, as RFC 3261 section 8.2.6 says:
 * the same Via, From, Call-ID and CSeq, and the To with a tag added.
 *
 * @param request - The refused request.
 * @param status - The status code, such as 403.
 * @param reason - The reason phrase, such as `Forbidden`.
 * @returns The response, ready to send.
 */
export function replyTo(request: SipRequest, status: number, reason: string): string {
  const lines = [`SIP/2.0 ${status} ${reason}`];
  for (const via of request.headers.get('via') ?? []) lines.push(`Via: ${via}`);
  const to = header(request, 'to') ?? '';
  lines.push(
    `From: ${header(request, 'from') ?? ''}`,
    `To: ${inDialog(request) ? to : `${to};tag=bridge`}`,
    `Call-ID: ${header(request, 'call-id') ?? ''}`,
    `CSeq: ${header(request, 'cseq') ?? ''}`,
    'Server: portfolio-sip-bridge',
    'Content-Length: 0',
  );
  return `${lines.join('\r\n')}\r\n\r\n`;
}
