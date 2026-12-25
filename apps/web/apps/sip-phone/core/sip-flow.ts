/**
 * Turns a call's SIP log into the steps of a ladder diagram: who sent each message to whom,
 * what it was (INVITE, 100 Trying), and which request each response answers.
 *
 * The log is already cleaned (addresses read `[IPv4]`, secrets `[hidden]`), so it is no longer
 * valid SIP, and a strict SIP parser such as JsSIP's would refuse it. These messages are only
 * shown, never acted on, so a plain split into start line, headers and body is enough.
 *
 * Framework-free: the phone's Flow tab draws what it returns.
 *
 * @packageDocumentation
 */

import type { LoggedMessage } from './call-history';

/** One header line of a SIP message, as it was written. */
export interface SipHeader {
  /** The header's name, such as `Via` or `CSeq`. */
  readonly name: string;
  /** Everything after the colon, trimmed. */
  readonly value: string;
}

/** A SIP message split for showing: its first line, its headers, and its body. */
export interface SipParts {
  /** The request line or status line, such as `INVITE sip:ivr@localhost SIP/2.0`. */
  readonly startLine: string;
  /** The headers in order, folded lines joined. */
  readonly headers: readonly SipHeader[];
  /** The body, such as an SDP offer; empty when there is none. */
  readonly body: string;
}

/** Long names for SIP's compact header forms (RFC 3261 section 7.3.3, and RFC 3515's `r`). */
const compactNames: Readonly<Record<string, string>> = {
  c: 'Content-Type',
  e: 'Content-Encoding',
  f: 'From',
  i: 'Call-ID',
  k: 'Supported',
  l: 'Content-Length',
  m: 'Contact',
  r: 'Refer-To',
  s: 'Subject',
  t: 'To',
  v: 'Via',
};

/**
 * Splits a SIP message into its start line, headers and body.
 *
 * @param text - The message, with lines ending in `\n` or `\r\n`.
 * @returns Its parts. A message with no blank line has no body.
 */
export function splitSipMessage(text: string): SipParts {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blank = lines.indexOf('');
  const head = blank === -1 ? lines : lines.slice(0, blank);
  const body = blank === -1 ? '' : lines.slice(blank + 1).join('\n');
  const [startLine = '', ...headerLines] = head;
  const headers: SipHeader[] = [];
  for (const line of headerLines) {
    const last = headers.at(-1);
    // A line that starts with white space continues the header above it.
    if (/^[ \t]/.test(line) && last !== undefined) {
      headers[headers.length - 1] = { name: last.name, value: `${last.value} ${line.trim()}` };
      continue;
    }
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim();
    headers.push({
      name: compactNames[name.toLowerCase()] ?? name,
      value: line.slice(colon + 1).trim(),
    });
  }
  return { startLine: startLine.trim(), headers, body };
}

/** The first value of a header, found by name in any case. */
export function headerValue(parts: SipParts, name: string): string | undefined {
  const lower = name.toLowerCase();
  return parts.headers.find((header) => header.name.toLowerCase() === lower)?.value;
}

/**
 * A lane of the ladder: the visitor's browser, the bridge that admits its calls, and the server
 * that answers them (Asterisk, through the bridge, or the far end's own server when the
 * browser calls it directly).
 */
export type FlowLane = 'browser' | 'bridge' | 'server';

/** How the call reached the far end, which decides the ladder's lanes. */
export type FlowRoute =
  /** Straight to the far end's server: lanes for the browser and that server. */
  | { readonly kind: 'direct' }
  /**
   * Through the host app's bridge: lanes for the browser and the bridge, and the server behind
   * it once the log holds the bridge's copy of its own leg (ADR 0042).
   */
  | { readonly kind: 'bridge' };

/** True when the log holds the bridge's copy of its own leg. */
const hasCopies = (log: readonly LoggedMessage[]) =>
  log.some((message) => message.direction === 'forwarded' || message.direction === 'refused');

/**
 * The ladder's lanes, from left to right.
 *
 * @param route - How the call reached the far end.
 * @param log - The call's messages: with the bridge's copy, the server gets a lane too.
 */
export function flowLanes(
  route: FlowRoute,
  log: readonly LoggedMessage[] = [],
): readonly FlowLane[] {
  if (route.kind === 'direct') return ['browser', 'server'];
  return hasCopies(log) ? ['browser', 'bridge', 'server'] : ['browser', 'bridge'];
}

/** One arrow of the ladder, or a mark where the bridge kept a message back. */
export interface FlowStep {
  /** The lane the message left from. */
  readonly from: FlowLane;
  /** The lane it reached; the same as `from` for a refusal. */
  readonly to: FlowLane;
  /** The logged message it stands for. */
  readonly message: LoggedMessage;
  /** The message split into parts, for its details card; empty for a refusal. */
  readonly parts: SipParts;
  /**
   * A request (`INVITE`), a response (`200 OK`), or a refusal: the bridge kept the browser's
   * last message back, and answered it itself if `status` is set.
   */
  readonly kind: 'request' | 'response' | 'refusal';
  /** The arrow's label: the method, or the status code and reason; empty for a refusal. */
  readonly label: string;
  /** The status code of a response, or of the bridge's answer to a refused message. */
  readonly status?: number;
  /**
   * Ties a request to its responses: the Call-ID with the CSeq number and method, the same for
   * an INVITE and the 100, 180 and 200 that answer it, and for the bridge's copy of each. An
   * ACK has its own, since it's a new request. Undefined when the message lacks those headers.
   */
  readonly transaction?: string;
}

/**
 * The ladder's steps for a call's log, in the order the browser saw them.
 *
 * Without the bridge's copy, each message goes between the browser and the far lane. With it,
 * the browser's messages stop at the bridge, the copy shows what the bridge sent on to the
 * server, and the server's messages cross the bridge unchanged to the browser. A refusal is
 * followed by the bridge's own answer, which comes from the bridge's lane.
 *
 * @param log - The call's cleaned SIP messages.
 * @param route - How the call reached the far end; through the bridge if left out.
 * @returns One step per message.
 */
export function flowSteps(
  log: readonly LoggedMessage[],
  route: FlowRoute = { kind: 'bridge' },
): FlowStep[] {
  const lanes = flowLanes(route, log);
  const far = lanes.at(-1) ?? 'server';
  const copied = lanes.length === 3;
  // The bridge's own answer comes right after its refusal.
  let answeredByBridge = false;
  return log.map((message) => {
    if (message.direction === 'refused') {
      answeredByBridge = message.status !== undefined;
      return {
        from: 'bridge',
        to: 'bridge',
        message,
        parts: { startLine: '', headers: [], body: '' },
        kind: 'refusal',
        label: '',
        ...(message.status === undefined ? {} : { status: message.status }),
      };
    }
    const parts = splitSipMessage(message.text);
    const fromBridge = message.direction === 'received' && answeredByBridge;
    if (message.direction === 'received') answeredByBridge = false;
    const ends: { from: FlowLane; to: FlowLane } =
      message.direction === 'sent'
        ? { from: 'browser', to: copied ? 'bridge' : far }
        : message.direction === 'forwarded'
          ? { from: 'bridge', to: 'server' }
          : { from: fromBridge ? 'bridge' : far, to: 'browser' };
    const status = /^SIP\/2\.0\s+(\d{3})\s*(.*)$/i.exec(parts.startLine);
    const callId = headerValue(parts, 'Call-ID');
    const cseq = headerValue(parts, 'CSeq')?.replace(/\s+/g, ' ').toUpperCase();
    const transaction =
      callId === undefined || cseq === undefined ? undefined : `${callId} ${cseq}`;
    const step = {
      ...ends,
      message,
      parts,
      ...(transaction === undefined ? {} : { transaction }),
    };
    if (status !== null) {
      const code = Number(status[1]);
      const reason = status[2]?.trim() ?? '';
      return {
        ...step,
        kind: 'response',
        status: code,
        label: reason === '' ? String(code) : `${code} ${reason}`,
      };
    }
    const method = /^([A-Z]+)\s/i.exec(parts.startLine)?.[1]?.toUpperCase();
    return { ...step, kind: 'request', label: method ?? (parts.startLine || '?') };
  });
}

/**
 * Which kind of response a status code is, for the arrow's color: 1xx provisional, 2xx success,
 * 3xx redirection, 4xx to 6xx failure.
 */
export function statusClass(status: number): 'provisional' | 'success' | 'redirect' | 'failure' {
  if (status < 200) return 'provisional';
  if (status < 300) return 'success';
  if (status < 400) return 'redirect';
  return 'failure';
}
