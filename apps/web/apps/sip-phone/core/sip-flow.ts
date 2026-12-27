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
export type FlowLane = 'browser' | 'bridge' | 'server' | 'app';

/**
 * The content type of Asterisk's summaries of the IVR's own call to an app, such as the one
 * menu option 4 joins (ADR 0043). That call runs inside Asterisk, so the browser sees no SIP of
 * it: the IVR sends these in MESSAGE requests on the visitor's call instead.
 */
export const appLegType = 'application/x-ivr-app-leg';

/** One of Asterisk's summaries of its call to an app. */
export type AppLegEvent =
  /** The IVR started calling the app. */
  | { readonly event: 'invite' }
  /** The app answered after `ringMs`, and the call lasted `talkMs`; `by` hung up. */
  | {
      readonly event: 'answered';
      readonly ringMs: number;
      readonly talkMs: number;
      readonly by: 'ivr' | 'app';
    }
  /** The app didn't answer: Asterisk's DIALSTATUS, such as NOANSWER. */
  | { readonly event: 'failed'; readonly status: string };

/**
 * Reads an app-leg summary from a logged message, if it is one: a MESSAGE request with
 * {@link appLegType} and a body such as `event=answered&ring=1200&talk=8000&by=ivr`.
 *
 * @param parts - The message, split.
 * @returns The event, or `undefined` for any other message or one not understood.
 */
export function readAppLeg(parts: SipParts): AppLegEvent | undefined {
  if (!/^MESSAGE\s/i.test(parts.startLine)) return undefined;
  const type = headerValue(parts, 'Content-Type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== appLegType) return undefined;
  const fields = new URLSearchParams(parts.body.trim());
  const count = (name: string) => {
    const value = Number(fields.get(name));
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  };
  switch (fields.get('event')) {
    case 'invite':
      return { event: 'invite' };
    case 'answered': {
      const ringMs = count('ring');
      const talkMs = count('talk');
      const by = fields.get('by');
      if (ringMs === undefined || talkMs === undefined || (by !== 'ivr' && by !== 'app'))
        return undefined;
      return { event: 'answered', ringMs, talkMs, by };
    }
    case 'failed': {
      const status = fields.get('status');
      return status !== null && /^[A-Z]{1,20}$/.test(status)
        ? { event: 'failed', status }
        : undefined;
    }
    default:
      return undefined;
  }
}

/** True when the log holds an app-leg summary. */
const hasAppLeg = (log: readonly LoggedMessage[]) =>
  log.some(
    (message) =>
      message.direction === 'received' && readAppLeg(splitSipMessage(message.text)) !== undefined,
  );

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
  const lanes: FlowLane[] = hasCopies(log)
    ? ['browser', 'bridge', 'server']
    : ['browser', 'bridge'];
  // Asterisk's summary of its call to an app draws that call in a lane of its own.
  if (hasAppLeg(log)) lanes.push(...(lanes.includes('server') ? [] : ['server' as const]), 'app');
  return lanes;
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
  /**
   * True for a step drawn from Asterisk's summary of its call to an app, not from a message the
   * browser saw. Its `message` holds the summary itself.
   */
  readonly summary?: true;
}

/** Asterisk's DIALSTATUS as the SIP status the ladder shows for it. */
const dialStatusCodes: Readonly<Record<string, number>> = {
  NOANSWER: 480,
  BUSY: 486,
  CANCEL: 487,
  CONGESTION: 503,
  CHANUNAVAIL: 503,
};

/** The ladder's steps for one app-leg summary, which arrived as `message`. */
function appLegSteps(
  event: AppLegEvent,
  message: LoggedMessage,
  invitedAt: number | undefined,
): FlowStep[] {
  const transaction = `app-leg ${invitedAt ?? message.at}`;
  const step = (
    from: FlowLane,
    to: FlowLane,
    at: number,
    label: string,
    status?: number,
  ): FlowStep => ({
    from,
    to,
    message: { ...message, at },
    parts: { startLine: '', headers: [], body: message.text.split(/\r?\n\r?\n/).at(-1) ?? '' },
    kind: status === undefined ? 'request' : 'response',
    label,
    ...(status === undefined ? {} : { status }),
    transaction: label === 'ACK' || label === 'BYE' ? `${transaction} ${label}` : transaction,
    summary: true,
  });
  if (event.event === 'invite') return [step('server', 'app', message.at, 'INVITE')];
  const start = invitedAt ?? message.at;
  if (event.event === 'failed') {
    const code = dialStatusCodes[event.status] ?? 500;
    return [step('app', 'server', message.at, `${code} ${event.status}`, code)];
  }
  const answered = start + event.ringMs;
  const ended = answered + event.talkMs;
  const [hangs, hears]: [FlowLane, FlowLane] =
    event.by === 'ivr' ? ['server', 'app'] : ['app', 'server'];
  const bye = `${transaction} BYE`;
  return [
    step('app', 'server', answered, '200 OK', 200),
    step('server', 'app', answered, 'ACK'),
    { ...step(hangs, hears, ended, 'BYE'), transaction: bye },
    { ...step(hears, hangs, ended, '200 OK', 200), transaction: bye },
  ];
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
  // With the bridge's copy, the browser's messages stop at the bridge and the server answers
  // from its own lane. Without it, the far end is the bridge's lane, or the server's when the
  // browser called it directly.
  const copied = route.kind === 'bridge' && hasCopies(log);
  const far: FlowLane = route.kind === 'direct' || copied ? 'server' : 'bridge';
  // The bridge's own answer comes right after its refusal.
  let answeredByBridge = false;
  // When the IVR started calling an app, for the times in Asterisk's later summary.
  let invitedAt: number | undefined;
  const summaries: FlowStep[] = [];
  const steps = log.map((message): FlowStep => {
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
    const appLeg = message.direction === 'received' ? readAppLeg(parts) : undefined;
    if (appLeg !== undefined) {
      summaries.push(...appLegSteps(appLeg, message, invitedAt));
      invitedAt = appLeg.event === 'invite' ? message.at : undefined;
    }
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
  if (summaries.length === 0) return steps;
  // Each summary step goes where its time puts it; a step at the same time as a message the
  // browser saw comes after it.
  return [...steps, ...summaries]
    .map((step, order) => ({ step, order }))
    .sort((a, b) => a.step.message.at - b.step.message.at || a.order - b.order)
    .map(({ step }) => step);
}

/** A call's audio as the ladder draws it: where it starts, what carries it, and how. */
export interface FlowMedia {
  /** The step after which the audio flows: the ACK of the answered INVITE, or its 200. */
  readonly after: number;
  /** The step where it stops, such as the BYE; undefined while nothing ended it. */
  readonly until?: number;
  /** The codec the answer chose, such as `opus/48000/2`. */
  readonly codec?: string;
  /** True when the browser's side offered only relay addresses (TURN). */
  readonly relay: boolean;
}

/** The first codec of an SDP body's audio line, as its rtpmap names it. */
function sdpCodec(sdp: string): string | undefined {
  const payload = /^m=audio\s+\d+\s+\S+\s+(\d+)/m.exec(sdp)?.[1];
  if (payload === undefined) return undefined;
  return new RegExp(`^a=rtpmap:${payload}\\s+(\\S+)`, 'm').exec(sdp)?.[1];
}

/**
 * The audio each answered INVITE set up, from the browser's own messages: it starts at the ACK
 * (or the 200, if there was none) and runs to the BYE or CANCEL of that call.
 *
 * @param steps - The ladder's steps, from {@link flowSteps}.
 * @returns One entry per call whose INVITE was answered with SDP.
 */
export function flowMedia(steps: readonly FlowStep[]): FlowMedia[] {
  const media: FlowMedia[] = [];
  const seen = new Set<string>();
  const own = (step: FlowStep) =>
    step.message.direction === 'sent' || step.message.direction === 'received';
  steps.forEach((step, index) => {
    const callId = step.transaction?.split(' ')[0];
    if (callId === undefined || seen.has(callId) || !own(step)) return;
    if (step.kind !== 'response' || step.status === undefined || step.status >= 300) return;
    if (step.status < 200 || !step.transaction?.endsWith(' INVITE') || step.parts.body === '')
      return;
    seen.add(callId);
    const sameCall = (other: FlowStep) => other.transaction?.split(' ')[0] === callId && own(other);
    const ack = steps.findIndex(
      (other, at) => at > index && sameCall(other) && other.label === 'ACK',
    );
    const after = ack === -1 ? index : ack;
    const end = steps.findIndex(
      (other, at) =>
        at > after && sameCall(other) && (other.label === 'BYE' || other.label === 'CANCEL'),
    );
    const codec = sdpCodec(step.parts.body);
    const relay = steps.some(
      (other) =>
        sameCall(other) &&
        other.message.direction === 'sent' &&
        / typ relay/.test(other.parts.body) &&
        !/ typ (host|srflx)/.test(other.parts.body),
    );
    media.push({
      after,
      ...(end === -1 ? {} : { until: end }),
      ...(codec === undefined ? {} : { codec }),
      relay,
    });
  });
  return media;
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
