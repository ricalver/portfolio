/**
 * Reads one SIP message from a browser into a checked {@link SipFrame}, or says why it can't.
 *
 * Nothing a browser sends is trusted. Each frame is checked in this order, and the first
 * failure refuses it:
 *
 * 1. Sanitize: no control characters, no bare CR or LF, a blank line after the headers, and
 *    no folded or oversized header lines.
 * 2. Exactly one message: `Content-Length` must match the body's size in bytes, so a second
 *    message can't ride along in the same frame (RFC 7118 allows one per frame).
 * 3. Schema: every header the bridge relies on appears the right number of times and has the
 *    right shape (zod), and the Request-URI's user decodes safely.
 * 4. Method: anything but INVITE, ACK, CANCEL and BYE is refused with 405.
 *
 * Only a frame that passes is forwarded, unchanged, so Asterisk gets exactly the message the
 * bridge checked. Popular SIP parsers for Node are unmaintained or tied to a user agent
 * (JsSIP's needs a running UA), so the reading is written here; the value checks use zod.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** The requests a browser may send. */
export const allowedMethods = ['INVITE', 'ACK', 'CANCEL', 'BYE'] as const;

/** A request method the bridge forwards. */
export type Method = (typeof allowedMethods)[number];

/** A checked request from the browser. */
export interface SipRequestFrame {
  /** Always `request`. */
  readonly kind: 'request';
  /** The method. */
  readonly method: Method;
  /** The Request-URI's user, decoded, or null when the URI has none. */
  readonly user: string | null;
  /** The Call-ID. */
  readonly callId: string;
  /** The To header's tag, or null when the request starts a dialog. */
  readonly toTag: string | null;
  /** The CSeq number and method. */
  readonly cseq: { readonly seq: number; readonly method: Method };
}

/** A checked response from the browser. */
export interface SipResponseFrame {
  /** Always `response`. */
  readonly kind: 'response';
  /** The status code. */
  readonly status: number;
  /** The Call-ID. */
  readonly callId: string;
  /** The CSeq number and the method of the request it answers. */
  readonly cseq: { readonly seq: number; readonly method: string };
}

/** A SIP message that passed every check. */
export type SipFrame = SipRequestFrame | SipResponseFrame;

/** The headers a refusal needs to answer the request (RFC 3261 section 8.2.6). */
export interface Transaction {
  /** Every Via, in order. */
  readonly via: readonly string[];
  /** The From header. */
  readonly from: string;
  /** The To header. */
  readonly to: string;
  /** The Call-ID. */
  readonly callId: string;
  /** The CSeq header. */
  readonly cseq: string;
  /** The request's method; an ACK is never answered. */
  readonly method: string;
}

/** The result of reading a frame. */
export type Parsed =
  | {
      readonly ok: true;
      readonly frame: SipFrame;
      /** What a refusal can be built from; null for a response, which is never answered. */
      readonly transaction: Transaction | null;
    }
  | {
      readonly ok: false;
      /** 400 for a malformed message, 405 for a method the bridge doesn't forward. */
      readonly status: 400 | 405;
      /** Why, for the log. */
      readonly reason: string;
      /** What a refusal can be built from, or null when the request can't be answered. */
      readonly transaction: Transaction | null;
    };

/** The most header lines a message may have. JsSIP's INVITE has about a dozen. */
export const maxHeaders = 50;
/** The longest header line accepted, in characters. */
export const maxHeaderLine = 2048;

/** Compact header names (RFC 3261 section 7.3.3) and the full names they stand for. */
const compactNames: Readonly<Record<string, string>> = {
  i: 'call-id',
  f: 'from',
  t: 'to',
  v: 'via',
  l: 'content-length',
  m: 'contact',
  c: 'content-type',
};

/** Any control character but CR and LF, which only ever appear together as CRLF. */
const controlCharacter = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const headerLine = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+)[ \t]*:[ \t]*(.*)$/;
const requestLine = /^([A-Z]{1,16}) (sips?:[^\s]{1,512}) SIP\/2\.0$/;
const statusLine = /^SIP\/2\.0 ([1-6]\d\d) [^\r\n]{0,128}$/;

/** RFC 3261 `word` characters, which a Call-ID is made of. */
const callIdSchema = z
  .string()
  .max(256)
  .regex(/^[A-Za-z0-9\-.!%*_+`'~()<>:\\"/[\]?{}]+(@[A-Za-z0-9\-.!%*_+`'~()<>:\\"/[\]?{}]+)?$/);
const cseqSchema = z
  .string()
  .regex(/^\d{1,10} [A-Z]{1,16}$/)
  .transform((value) => {
    const [seq = '', method = ''] = value.split(' ');
    return { seq: Number(seq), method };
  })
  .refine(({ seq }) => seq < 2 ** 31, 'CSeq number too large');
/** RFC 3261 `token` characters, which a tag is made of. */
const tagSchema = z
  .string()
  .max(128)
  .regex(/^[A-Za-z0-9\-.!%*_+`'~]+$/);
/** The users the bridge reads: plain extensions, nothing that needs escaping. */
const userSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9._~+-]+$/);
const maxForwardsSchema = z
  .string()
  .regex(/^\d{1,3}$/)
  .refine((value) => Number(value) <= 255);

/** Headers every message must have exactly once, and the ones it must have at least once. */
const once = ['call-id', 'cseq', 'from', 'to', 'content-length'] as const;

/**
 * Reads and checks one frame from a browser.
 *
 * @param text - The frame's text. A WebSocket frame carries one SIP message (RFC 7118).
 * @returns The checked frame, or why it was refused and how to answer it.
 */
export function parseFrame(text: string): Parsed {
  const bad = (reason: string, transaction: Transaction | null = null): Parsed => ({
    ok: false,
    status: 400,
    reason,
    transaction,
  });

  // 1. Sanitize, before reading anything.
  if (controlCharacter.test(text)) return bad('control character');
  if (/\r(?!\n)|(?<!\r)\n/.test(text)) return bad('bare line break');
  const end = text.indexOf('\r\n\r\n');
  if (end === -1) return bad('no end of headers');
  const lines = text.slice(0, end).split('\r\n');
  const body = text.slice(end + 4);
  if (lines.length - 1 > maxHeaders) return bad('too many headers');

  const headers = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    if (line.length > maxHeaderLine) return bad('header too long');
    if (/^[ \t]/.test(line)) return bad('folded header');
    const match = headerLine.exec(line);
    if (!match) return bad('malformed header');
    const raw = (match[1] ?? '').toLowerCase();
    const name = compactNames[raw] ?? raw;
    headers.set(name, [...(headers.get(name) ?? []), (match[2] ?? '').trim()]);
  }

  const first = lines[0] ?? '';
  const request = requestLine.exec(first);
  const status = statusLine.exec(first);
  if (!request && !status) return bad('start line');
  const method = request?.[1] ?? '';

  for (const name of once) {
    if (headers.get(name)?.length !== 1) return bad(`${name} must appear once`);
  }
  const via = headers.get('via') ?? [];
  if (via.length === 0) return bad('no via');
  const value = (name: (typeof once)[number]): string => headers.get(name)?.[0] ?? '';
  const transaction: Transaction | null = request
    ? {
        via,
        from: value('from'),
        to: value('to'),
        callId: value('call-id'),
        cseq: value('cseq'),
        method,
      }
    : null;

  // 2. Exactly one message in the frame.
  const length = value('content-length');
  if (!/^\d{1,6}$/.test(length) || Number(length) !== Buffer.byteLength(body, 'utf8')) {
    return bad('content length does not match the body', transaction);
  }

  // 3. The schema of the headers the bridge reads.
  const callId = callIdSchema.safeParse(value('call-id'));
  if (!callId.success) return bad('call-id', transaction);
  const cseq = cseqSchema.safeParse(value('cseq'));
  if (!cseq.success) return bad('cseq', transaction);

  if (status) {
    return {
      ok: true,
      frame: {
        kind: 'response',
        status: Number(status[1]),
        callId: callId.data,
        cseq: cseq.data,
      },
      transaction: null,
    };
  }

  const maxForwards = headers.get('max-forwards') ?? [];
  if (maxForwards.length !== 1 || !maxForwardsSchema.safeParse(maxForwards[0]).success) {
    return bad('max-forwards', transaction);
  }
  const user = uriUser(request?.[2] ?? '');
  if (user === undefined) return bad('request-uri user', transaction);
  const tag = /;\s*tag=([^;\s>]*)/i.exec(value('to'));
  const toTag = tag ? tagSchema.safeParse(tag[1]) : null;
  if (toTag && !toTag.success) return bad('to tag', transaction);

  // 4. The method.
  if (!isAllowed(method)) {
    return { ok: false, status: 405, reason: `method ${method}`, transaction };
  }
  if (cseq.data.method !== method) return bad('cseq method', transaction);
  return {
    ok: true,
    frame: {
      kind: 'request',
      method,
      user,
      callId: callId.data,
      toTag: toTag?.data ?? null,
      cseq: { seq: cseq.data.seq, method },
    },
    transaction,
  };
}

function isAllowed(method: string): method is Method {
  return (allowedMethods as readonly string[]).includes(method);
}

/**
 * True for a keep-alive: a frame of nothing but CRLFs, which RFC 5626 uses to keep a connection
 * open. Asterisk sends them, and a browser may too. They carry no SIP and are never forwarded.
 *
 * @param text - A frame.
 */
export function isKeepalive(text: string): boolean {
  return /^(\r\n){1,2}$/.test(text);
}

/**
 * Returns the user part of a SIP URI, decoded, such as `ivr` for
 * `sip:ivr@example.invalid;transport=ws`.
 *
 * @param uri - A `sip:` or `sips:` URI.
 * @returns The user; null when the URI has none; undefined when it is malformed, such as a
 * bad %-escape or a character an extension never has.
 */
export function uriUser(uri: string): string | null | undefined {
  const match = /^sips?:([^@;?]*)@/i.exec(uri);
  if (!match) return /^sips?:[^@]+$/i.test(uri) ? null : undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(match[1] ?? '');
  } catch {
    return undefined;
  }
  return userSchema.safeParse(decoded).success ? decoded : undefined;
}

/**
 * Builds the bridge's own answer to a request it won't forward, as RFC 3261 section 8.2.6 says:
 * the same Via, From, Call-ID and CSeq, and the To with a tag added.
 *
 * @param transaction - The refused request's headers.
 * @param status - The status code, such as 403.
 * @param reason - The reason phrase, such as `Forbidden`.
 * @returns The response, or null for an ACK, which is never answered.
 */
export function replyTo(transaction: Transaction, status: number, reason: string): string | null {
  if (transaction.method === 'ACK') return null;
  const tagged = /;\s*tag=/i.test(transaction.to);
  const lines = [
    `SIP/2.0 ${status} ${reason}`,
    ...transaction.via.map((via) => `Via: ${via}`),
    `From: ${transaction.from}`,
    `To: ${tagged ? transaction.to : `${transaction.to};tag=bridge`}`,
    `Call-ID: ${transaction.callId}`,
    `CSeq: ${transaction.cseq}`,
    'Server: portfolio-sip-bridge',
    'Content-Length: 0',
  ];
  return `${lines.join('\r\n')}\r\n\r\n`;
}
