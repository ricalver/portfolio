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
 * 3. Schema: only the headers in {@link headerSchemas} are allowed, each the number of times
 *    it lists, and every value must match that header's own schema (zod). The Request-URI's
 *    user must decode safely, and a body must be SDP.
 * 4. Method: anything but INVITE, ACK, CANCEL and BYE is refused with 405.
 *
 * A frame that passes is rebuilt from what was checked ({@link serializeFrame}), so Asterisk
 * only ever gets values the bridge read. Popular SIP parsers for Node are unmaintained or tied
 * to a user agent (JsSIP's needs a running UA), so the reading is written here; the value
 * checks use zod.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** The requests a browser may send. */
export const allowedMethods = ['INVITE', 'ACK', 'CANCEL', 'BYE'] as const;

/** A request method the bridge forwards. */
export type Method = (typeof allowedMethods)[number];

/**
 * Headers only the bridge writes, never taken from a browser: the id that ties the call return
 * app's callback to the connection that asked for it (ADR 0044).
 */
export type BridgeHeaderName = 'X-Callback-Id';

/** One checked header line, with its name spelled the standard way, such as `Call-ID`. */
export interface SipHeader {
  /** The header's name. */
  readonly name: HeaderName | BridgeHeaderName;
  /** Its value, trimmed. */
  readonly value: string;
}

/** A checked request from the browser. */
export interface SipRequestFrame {
  /** Always `request`. */
  readonly kind: 'request';
  /** The method. */
  readonly method: Method;
  /** The Request-URI. */
  readonly uri: string;
  /** The Request-URI's user, decoded; left out when the URI has none. */
  readonly user?: string;
  /** The Call-ID. */
  readonly callId: string;
  /** The To header's tag; left out when the request starts a dialog. */
  readonly toTag?: string;
  /** The CSeq number and method. */
  readonly cseq: { readonly seq: number; readonly method: Method };
  /** Every header, in the order the browser sent them. */
  readonly headers: readonly SipHeader[];
  /** The body: empty, or SDP. */
  readonly body: string;
}

/** A checked response from the browser. */
export interface SipResponseFrame {
  /** Always `response`. */
  readonly kind: 'response';
  /** The status code. */
  readonly status: number;
  /** The reason phrase, such as `OK`. */
  readonly phrase: string;
  /** The Call-ID. */
  readonly callId: string;
  /** The CSeq number and the method of the request it answers. */
  readonly cseq: { readonly seq: number; readonly method: string };
  /** Every header, in the order the browser sent them. */
  readonly headers: readonly SipHeader[];
  /** The body: empty, or SDP. */
  readonly body: string;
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

/** Why a frame was refused. */
export interface Refusal {
  readonly ok: false;
  /** 400 for a malformed message, 405 for a method the bridge doesn't forward. */
  readonly status: 400 | 405;
  /** Why, for the log. */
  readonly reason: string;
  /** What a refusal can be built from; left out when the frame can't be answered. */
  readonly transaction?: Transaction;
}

/** The result of reading a frame. */
export type Parsed =
  | {
      readonly ok: true;
      readonly frame: SipFrame;
      /** What a refusal can be built from; left out for a response, which is never answered. */
      readonly transaction?: Transaction;
    }
  | Refusal;

/** The most header lines a message may have. JsSIP's INVITE has about a dozen. */
export const maxHeaders = 50;
/** The longest header line accepted, in characters. */
export const maxHeaderLine = 2048;

/** RFC 3261 `token` characters, which tags, parameters and option tags are made of. */
const token = "[A-Za-z0-9\\-.!%*_+`'~]+";
/** A header parameter, such as `;tag=a1` or `;+sip.instance="<urn:uuid:1>"`. */
const parameter = `\\s*;\\s*(${token})(?:=(${token.slice(0, -2)}:\\[\\]]+|"[^"\\\\]{0,128}"))?`;
/** A name-addr: an optional display name, a SIP URI in angle brackets, then parameters. */
const nameAddr = new RegExp(
  `^(?:"(?:[^"\\\\]|\\\\[\\x20-\\x7E]){0,64}"\\s?|[A-Za-z0-9\\-.!%*_+\`'~ ]{0,64})` +
    `<sips?:[^<>"\\s]{1,256}>((?:${parameter})*)$`,
);
const host = '(?:[A-Za-z0-9.-]{1,253}|\\[[0-9A-Fa-f:.]{2,45}\\])(?::\\d{1,5})?';
const optionTags = new RegExp(`^${token}(?:\\s*,\\s*${token}){0,31}$`);
const printable = /^[\x20-\x7E]{1,256}$/;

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
const tagSchema = z
  .string()
  .max(128)
  .regex(new RegExp(`^${token}$`));
/** The users the bridge reads: plain extensions, nothing that needs escaping. */
const userSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9._~+-]+$/);

/** The fewest and most times a header may appear. */
export type Count = readonly [number, number];

/** How often a header may appear, and the schema of its value. */
export interface HeaderRule {
  /** The fewest and most times it may appear in a request. */
  readonly request: Count;
  /** The fewest and most times it may appear in a response. */
  readonly response: Count;
  /** Its value's schema. */
  readonly schema: z.ZodType<unknown, string>;
}

const optional: Count = [0, 1];
const once: Count = [1, 1];
const rule = (schema: z.ZodType<unknown, string>, count: Count = optional): HeaderRule => ({
  request: count,
  response: count,
  schema,
});

/**
 * The only headers a browser may send, by their standard spelling: how often each may appear
 * and what its value must look like. These are the headers JsSIP and the tests send; any
 * other header refuses the frame with 400.
 */
export const headerSchemas = {
  Via: rule(
    z.string().regex(new RegExp(`^SIP/2\\.0/(?:WSS?|UDP|TCP|TLS) ${host}(?:${parameter})*$`)),
    [1, 5],
  ),
  'Max-Forwards': {
    request: once,
    response: [0, 0],
    schema: z
      .string()
      .regex(/^\d{1,3}$/)
      .refine((value) => Number(value) <= 255),
  },
  From: rule(z.string().regex(nameAddr), once),
  To: rule(z.string().regex(nameAddr), once),
  'Call-ID': rule(callIdSchema, once),
  CSeq: rule(cseqSchema, once),
  'Content-Length': rule(z.string().regex(/^\d{1,6}$/), once),
  Contact: rule(z.string().regex(nameAddr)),
  'Content-Type': rule(z.string().regex(/^application\/sdp$/i)),
  Accept: rule(z.string().regex(/^application\/sdp(?:\s*,\s*[a-z]+\/[a-z0-9.+-]+){0,7}$/i)),
  Allow: rule(z.string().regex(/^[A-Z]{1,16}(?:\s*,\s*[A-Z]{1,16}){0,15}$/)),
  'Allow-Events': rule(z.string().regex(optionTags)),
  Require: rule(z.string().regex(optionTags)),
  Supported: rule(z.string().regex(optionTags)),
  'Session-Expires': rule(z.string().regex(/^\d{1,10}(?:\s*;\s*refresher=(?:uac|uas))?$/)),
  'Min-SE': rule(z.string().regex(/^\d{1,10}$/)),
  Reason: rule(z.string().regex(printable)),
  'User-Agent': rule(z.string().regex(printable)),
  'X-Test-Id': rule(tagSchema),
  // ADR 0044: the delay the visitor picked before the call return app calls back, in seconds.
  // The bridge clamps it and writes its own value; on any other call it is dropped.
  'X-Callback-Delay': rule(z.string().regex(/^\d{1,3}$/)),
} as const satisfies Record<string, HeaderRule>;

/** A header the bridge allows, by its standard spelling. */
export type HeaderName = keyof typeof headerSchemas;

/** Every allowed header by its lowercase name, plus RFC 3261 compact forms (section 7.3.3). */
const headerNames: ReadonlyMap<string, HeaderName> = new Map<string, HeaderName>([
  ...(Object.keys(headerSchemas) as HeaderName[]).map((name): [string, HeaderName] => [
    name.toLowerCase(),
    name,
  ]),
  ['i', 'Call-ID'],
  ['f', 'From'],
  ['t', 'To'],
  ['v', 'Via'],
  ['l', 'Content-Length'],
  ['m', 'Contact'],
  ['c', 'Content-Type'],
  ['k', 'Supported'],
  ['x', 'Session-Expires'],
]);

/** Any control character but CR and LF, which only ever appear together as CRLF. */
const controlCharacter = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const headerLine = /^([!#$%&'*+.^_`|~0-9A-Za-z-]+)[ \t]*:[ \t]*(.*)$/;
const requestLine = /^([A-Z]{1,16}) (sips?:[^\s<>"]{1,512}) SIP\/2\.0$/;
const statusLine = /^SIP\/2\.0 ([1-6]\d\d) ([\x20-\x7E]{0,128})$/;
/** An SDP line (RFC 8866): a type letter, `=`, then text; the body ends with a CRLF. */
const sdpLine = /^[a-z]=[\x20-\x7E\u00A0-\uFFFF]*$/;

/**
 * Reads and checks one frame from a browser.
 *
 * @param text - The frame's text. A WebSocket frame carries one SIP message (RFC 7118).
 * @returns The checked frame, or why it was refused and how to answer it.
 */
export function parseFrame(text: string): Parsed {
  const bad = (reason: string, transaction?: Transaction): Refusal => ({
    ok: false,
    status: 400,
    reason,
    ...(transaction ? { transaction } : {}),
  });

  // 1. Sanitize, before reading anything.
  if (controlCharacter.test(text)) return bad('control character');
  if (/\r(?!\n)|(?<!\r)\n/.test(text)) return bad('bare line break');
  const end = text.indexOf('\r\n\r\n');
  if (end === -1) return bad('no end of headers');
  const lines = text.slice(0, end).split('\r\n');
  const body = text.slice(end + 4);
  if (lines.length - 1 > maxHeaders) return bad('too many headers');

  const raw: { readonly name: string; readonly value: string }[] = [];
  for (const line of lines.slice(1)) {
    if (line.length > maxHeaderLine) return bad('header too long');
    if (/^[ \t]/.test(line)) return bad('folded header');
    const match = headerLine.exec(line);
    if (!match) return bad('malformed header');
    raw.push({ name: (match[1] ?? '').toLowerCase(), value: (match[2] ?? '').trim() });
  }
  const valuesOf = (name: HeaderName): string[] =>
    raw.filter((header) => headerNames.get(header.name) === name).map(({ value }) => value);

  const first = lines[0] ?? '';
  const request = requestLine.exec(first);
  const status = statusLine.exec(first);
  if (!request && !status) return bad('start line');
  const method = request?.[1] ?? '';

  for (const name of ['Call-ID', 'CSeq', 'From', 'To', 'Content-Length'] as const) {
    if (valuesOf(name).length !== 1) return bad(`${name.toLowerCase()} must appear once`);
  }
  const via = valuesOf('Via');
  if (via.length === 0) return bad('no via');
  const value = (name: HeaderName): string => valuesOf(name)[0] ?? '';
  const transaction: Transaction | undefined = request
    ? {
        via,
        from: value('From'),
        to: value('To'),
        callId: value('Call-ID'),
        cseq: value('CSeq'),
        method,
      }
    : undefined;

  // 2. Exactly one message in the frame.
  const length = value('Content-Length');
  if (!/^\d{1,6}$/.test(length) || Number(length) !== Buffer.byteLength(body, 'utf8')) {
    return bad('content length does not match the body', transaction);
  }

  // 3. Only allowed headers, each as often as its rule says, each value to its schema.
  const headers: SipHeader[] = [];
  for (const header of raw) {
    const name = headerNames.get(header.name);
    if (!name) return bad(`header ${header.name}`, transaction);
    headers.push({ name, value: header.value });
  }
  for (const [name, headerRule] of Object.entries(headerSchemas) as [HeaderName, HeaderRule][]) {
    const values = valuesOf(name);
    const [fewest, most] = request ? headerRule.request : headerRule.response;
    if (values.length < fewest || values.length > most) {
      return bad(`${name.toLowerCase()} count`, transaction);
    }
    if (!values.every((each) => headerRule.schema.safeParse(each).success)) {
      return bad(name.toLowerCase(), transaction);
    }
  }
  const callId = value('Call-ID');
  const cseq = cseqSchema.safeParse(value('CSeq'));
  if (!cseq.success) return bad('cseq', transaction);
  const toTag = headerTag(value('To'));
  if (toTag.kind === 'malformed') return bad('to tag', transaction);
  if (body !== '') {
    if (valuesOf('Content-Type').length === 0) return bad('body without content-type', transaction);
    if (
      !body.endsWith('\r\n') ||
      !body
        .slice(0, -2)
        .split('\r\n')
        .every((line) => sdpLine.test(line))
    ) {
      return bad('body is not SDP', transaction);
    }
  }

  if (status) {
    return {
      ok: true,
      frame: {
        kind: 'response',
        status: Number(status[1]),
        phrase: status[2] ?? '',
        callId,
        cseq: cseq.data,
        headers,
        body,
      },
    };
  }

  const uri = request?.[2] ?? '';
  const user = uriUser(uri);
  if (user.kind === 'malformed') return bad('request-uri user', transaction);

  // 4. The method.
  if (!isAllowed(method)) {
    return {
      ok: false,
      status: 405,
      reason: `method ${method}`,
      ...(transaction ? { transaction } : {}),
    };
  }
  if (cseq.data.method !== method) return bad('cseq method', transaction);
  return {
    ok: true,
    frame: {
      kind: 'request',
      method,
      uri,
      ...(user.kind === 'user' ? { user: user.user } : {}),
      callId,
      ...(toTag.kind === 'tag' ? { toTag: toTag.tag } : {}),
      cseq: { seq: cseq.data.seq, method },
      headers,
      body,
    },
    ...(transaction ? { transaction } : {}),
  };
}

function isAllowed(method: string): method is Method {
  return (allowedMethods as readonly string[]).includes(method);
}

/**
 * Writes a checked frame back out as SIP text: its start line, its headers in the order they
 * came with their standard names, and its body. This, not the browser's own text, is what the
 * bridge forwards.
 *
 * @param frame - A frame {@link parseFrame} accepted.
 * @returns The message text.
 */
export function serializeFrame(frame: SipFrame): string {
  const start =
    frame.kind === 'request'
      ? `${frame.method} ${frame.uri} SIP/2.0`
      : `SIP/2.0 ${frame.status} ${frame.phrase}`;
  const lines = [start, ...frame.headers.map(({ name, value }) => `${name}: ${value}`)];
  return `${lines.join('\r\n')}\r\n\r\n${frame.body}`;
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

/** A SIP URI's user part: the decoded user, no user at all, or one that isn't safe to read. */
export type UriUser =
  | { readonly kind: 'user'; readonly user: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'malformed' };

/**
 * Reads the user part of a SIP URI, decoded, such as `ivr` for
 * `sip:ivr@example.invalid;transport=ws`.
 *
 * @param uri - A `sip:` or `sips:` URI.
 * @returns The user; `none` when the URI has none; `malformed` for a bad %-escape, a character
 * an extension never has, or a URI that isn't SIP.
 */
export function uriUser(uri: string): UriUser {
  const match = /^sips?:([^@;?]*)@/i.exec(uri);
  if (!match) return /^sips?:[^@]+$/i.test(uri) ? { kind: 'none' } : { kind: 'malformed' };
  let decoded: string;
  try {
    decoded = decodeURIComponent(match[1] ?? '');
  } catch {
    return { kind: 'malformed' };
  }
  return userSchema.safeParse(decoded).success
    ? { kind: 'user', user: decoded }
    : { kind: 'malformed' };
}

/** A From or To header's tag: the tag, no tag, or one that isn't a valid tag. */
export type HeaderTag =
  | { readonly kind: 'tag'; readonly tag: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'malformed' };

/**
 * Reads the `tag` parameter of a From or To header. Only the header's own parameters, after
 * the URI's closing `>`, count: `<sip:ivr@x;tag=a>` has a URI parameter named tag, not a tag.
 *
 * @param value - A From or To value, such as `"IVR" <sip:ivr@x>;tag=a1`.
 * @returns The tag; `none` when there is none; `malformed` for an empty, repeated or invalid
 * tag, or a value that isn't a name-addr.
 */
export function headerTag(value: string): HeaderTag {
  const match = nameAddr.exec(value);
  if (!match) return { kind: 'malformed' };
  const tags = [...(match[1] ?? '').matchAll(new RegExp(parameter, 'g'))]
    .filter(([, name]) => name?.toLowerCase() === 'tag')
    .map(([, , tag]) => tag ?? '');
  if (tags.length === 0) return { kind: 'none' };
  const [tag = ''] = tags;
  return tags.length === 1 && tagSchema.safeParse(tag).success
    ? { kind: 'tag', tag }
    : { kind: 'malformed' };
}

/**
 * Builds the bridge's own answer to a request it won't forward, as RFC 3261 section 8.2.6 says:
 * the same Via, From, Call-ID and CSeq, and the To with a tag added. Never send it for an ACK,
 * which is never answered.
 *
 * @param transaction - The refused request's headers.
 * @param status - The status code, such as 403.
 * @param reason - The reason phrase, such as `Forbidden`.
 * @returns The response.
 */
export function replyTo(transaction: Transaction, status: number, reason: string): string {
  const tagged = headerTag(transaction.to).kind === 'tag';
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

/**
 * What the bridge reads from a message Asterisk sends: just enough to see a call end, and to
 * tell the call return app's one callback (ADR 0044) from any other request.
 */
export type AsteriskMessage =
  | {
      readonly kind: 'request';
      readonly method: string;
      readonly callId: string;
      /** Its CSeq number, when it has a valid CSeq. */
      readonly seq?: number;
      /** True when its To header has a tag, so the request belongs to a dialog. */
      readonly inDialog: boolean;
      /** Its Via, From, To, Call-ID and CSeq, for an answer from the bridge, when it has them. */
      readonly transaction?: Transaction;
      /** Its `X-Callback-Id`, which names the connection a callback is for (ADR 0044). */
      readonly callbackId?: string;
    }
  | {
      readonly kind: 'response';
      readonly status: number;
      readonly callId: string;
      readonly cseq: { readonly seq: number; readonly method: string };
    }
  | { readonly kind: 'other' };

/**
 * Reads the start line, Call-ID and CSeq of a message from Asterisk, and for a request whether it
 * belongs to a dialog. Asterisk is trusted, and what passes goes to the browser unchanged; the
 * bridge only reads enough to see a call end and to keep out requests the browser never asked for.
 *
 * @param text - A frame from Asterisk.
 * @returns The parts the bridge needs, or `other` for a keep-alive or anything else.
 */
export function readAsterisk(text: string): AsteriskMessage {
  const lines = text.slice(0, Math.max(0, text.indexOf('\r\n\r\n'))).split('\r\n');
  const find = (long: string, short: string): string => {
    const line = lines.find((each) => new RegExp(`^(?:${long}|${short})\\s*:`, 'i').test(each));
    return line ? line.slice(line.indexOf(':') + 1).trim() : '';
  };
  const callId = find('call-id', 'i');
  const cseq = /^(\d{1,10}) ([A-Z]{1,16})$/.exec(find('cseq', 'cseq'));
  const first = lines[0] ?? '';
  const request = /^([A-Z]{1,16}) \S+ SIP\/2\.0$/.exec(first);
  if (request && callId) {
    const method = request[1] ?? '';
    const via = lines.filter((each) => /^(?:via|v)\s*:/i.test(each));
    const from = find('from', 'f');
    const to = find('to', 't');
    const cseqLine = find('cseq', 'cseq');
    const callbackId = find('x-callback-id', 'x-callback-id');
    return {
      kind: 'request',
      method,
      callId,
      ...(cseq ? { seq: Number(cseq[1]) } : {}),
      inDialog: headerTag(to).kind !== 'none',
      ...(callbackId ? { callbackId } : {}),
      ...(via.length > 0 && from && to && cseq
        ? {
            transaction: {
              via: via.map((line) => line.slice(line.indexOf(':') + 1).trim()),
              from,
              to,
              callId,
              cseq: cseqLine,
              method,
            },
          }
        : {}),
    };
  }
  const status = /^SIP\/2\.0 (\d{3}) /.exec(first);
  if (status && callId && cseq) {
    return {
      kind: 'response',
      status: Number(status[1]),
      callId,
      cseq: { seq: Number(cseq[1]), method: cseq[2] ?? '' },
    };
  }
  return { kind: 'other' };
}

/**
 * The bridge's copy of what it did with one frame from the browser (ADR 0042), sent only to a
 * phone that asked with `copy=1`: the text it forwarded to Asterisk, or that it refused the
 * frame, with its answer's status code.
 */
export type BridgeCopy =
  | { readonly copy: 'forwarded'; readonly text: string }
  | { readonly copy: 'refused'; readonly status?: number };

/**
 * Writes a {@link BridgeCopy} as a WebSocket text frame. It is JSON, which never parses as a
 * SIP message, so a client that didn't ask for copies drops it.
 *
 * @param copy - What the bridge did with the frame.
 * @returns The frame's text.
 */
export function copyFrame(copy: BridgeCopy): string {
  return JSON.stringify(copy);
}
