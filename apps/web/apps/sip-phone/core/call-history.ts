/**
 * The phone's call history: what each finished call was, with its SIP log, and how the list is
 * kept in the browser. It lasts for the browser session and for a set number of minutes after
 * each call at most, whichever ends first; anything older is dropped the next time it is read.
 *
 * Framework-free: the React hook `useCallHistory` builds on it.
 *
 * @packageDocumentation
 */

import type { CallProblem } from './call-state';
import { learnAddresses, scrubSipText, type AddressNames } from './scrub';
import type { SipTraffic } from './sip-adapter';

/** How many minutes a call stays in the history by default. */
export const defaultHistoryMinutes = 30;

/** The most calls the history keeps; the oldest go first. */
export const maxHistoryCalls = 20;

/** The most SIP messages one call's log keeps. A call to the sample IVR has about ten. */
export const maxLogMessages = 200;

/** The longest SIP message kept whole; longer ones are cut. A WebRTC offer is under 10 KB. */
export const maxMessageLength = 16_384;

/** Where the history is stored in `sessionStorage`. */
export const historyStorageKey = 'sip-phone:history';

/** One SIP message in a call's log, cleaned by {@link scrubSipText}. */
export interface LoggedMessage extends SipTraffic {
  /** Milliseconds from the start of the call. */
  readonly at: number;
}

/** How a call in the history finished. */
export type CallResult =
  /** Answered, then hung up by either side. */
  | { readonly kind: 'answered'; readonly seconds: number }
  /** Hung up or cancelled before anyone answered. */
  | { readonly kind: 'not-answered' }
  /** It could not be placed, or was cut off. */
  | { readonly kind: 'failed'; readonly problem: CallProblem };

/** One finished call. */
export interface CallRecord {
  /** Unique within the history. */
  readonly id: string;
  /** The address called. */
  readonly target: string;
  /** When the call started, in milliseconds since the epoch. */
  readonly startedAt: number;
  /** When it finished, in milliseconds since the epoch. */
  readonly endedAt: number;
  /** How it finished. */
  readonly result: CallResult;
  /** Its SIP messages in order, cleaned. */
  readonly log: readonly LoggedMessage[];
  /**
   * True when the browser called the far end's own server directly, not through the host
   * app's bridge, so its ladder has no bridge lane.
   */
  readonly direct?: true;
  /** True for an app's callback (ADR 0044): the far end called the browser. */
  readonly incoming?: true;
}

/**
 * Cleans one SIP message for a call's log: hides addresses and secrets, cuts it to
 * {@link maxMessageLength}, and ends its lines with `\n` alone.
 *
 * @param traffic - The message as the adapter reported it.
 * @param at - Milliseconds from the start of the call.
 * @param names - The call's address owners: the message adds what it tells, and the addresses
 *   known are named rather than hidden.
 * @param far - Who the far end is, for the owners the message tells.
 * @returns The message as the log keeps it.
 */
export function logMessage(
  traffic: SipTraffic,
  at: number,
  names?: AddressNames,
  far?: 'asterisk' | 'server',
): LoggedMessage {
  const cut = { ...traffic, text: traffic.text.slice(0, maxMessageLength) };
  if (names !== undefined) learnAddresses(cut, names, far);
  const text = scrubSipText(cut.text, names).replace(/\r\n?/g, '\n').trimEnd();
  return {
    direction: traffic.direction,
    text,
    at: Math.max(0, Math.round(at)),
    ...(traffic.status === undefined ? {} : { status: traffic.status }),
  };
}

/** The calls still inside their lifetime at `now`, newest first, at most {@link maxHistoryCalls}. */
export function pruneHistory(
  calls: readonly CallRecord[],
  now: number,
  lifetimeMs: number,
): readonly CallRecord[] {
  return [...calls]
    .filter((call) => call.endedAt <= now && now - call.endedAt < lifetimeMs)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, maxHistoryCalls);
}

/** When the oldest call in `calls` runs out, in milliseconds since the epoch, if any. */
export function nextExpiry(calls: readonly CallRecord[], lifetimeMs: number): number | undefined {
  if (calls.length === 0) return undefined;
  return Math.min(...calls.map((call) => call.endedAt)) + lifetimeMs;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readResult(value: unknown): CallResult | undefined {
  if (!isRecord(value)) return undefined;
  if (value.kind === 'answered' && isTime(value.seconds)) {
    return { kind: 'answered', seconds: value.seconds };
  }
  if (value.kind === 'not-answered') return { kind: 'not-answered' };
  if (value.kind === 'failed' && typeof value.problem === 'string') {
    return { kind: 'failed', problem: value.problem as CallProblem };
  }
  return undefined;
}

const directions: readonly SipTraffic['direction'][] = ['sent', 'received', 'forwarded', 'refused'];

function readMessage(value: unknown): LoggedMessage | undefined {
  if (!isRecord(value) || !isTime(value.at) || typeof value.text !== 'string') return undefined;
  const { direction, status } = value;
  if (!directions.some((known) => known === direction)) return undefined;
  const code = typeof status === 'number' && Number.isInteger(status) ? { status } : {};
  // Cleaned again: what is stored could come from an older version of the phone.
  return logMessage(
    { direction: direction as SipTraffic['direction'], text: value.text, ...code },
    value.at,
  );
}

function readCall(value: unknown): CallRecord | undefined {
  if (!isRecord(value)) return undefined;
  const { id, target, startedAt, endedAt, log } = value;
  const result = readResult(value.result);
  if (typeof id !== 'string' || typeof target !== 'string' || result === undefined) {
    return undefined;
  }
  if (!isTime(startedAt) || !isTime(endedAt) || !Array.isArray(log)) return undefined;
  const messages = log
    .slice(0, maxLogMessages)
    .map(readMessage)
    .filter((message) => message !== undefined);
  return {
    id,
    target,
    startedAt,
    endedAt,
    result,
    log: messages,
    ...(value.direct === true ? { direct: true } : {}),
    ...(value.incoming === true ? { incoming: true } : {}),
  };
}

/**
 * Reads the history from storage, dropping anything expired or malformed, and removes the
 * stored copy when nothing is left.
 *
 * @param storage - Where it is kept, normally `sessionStorage`.
 * @param now - The time, in milliseconds since the epoch.
 * @param lifetimeMs - How long a call stays after it ends.
 * @returns The calls, newest first.
 */
export function loadHistory(
  storage: Storage,
  now: number,
  lifetimeMs: number,
): readonly CallRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage.getItem(historyStorageKey) ?? '[]');
  } catch {
    parsed = [];
  }
  const calls = Array.isArray(parsed)
    ? parsed.map(readCall).filter((call) => call !== undefined)
    : [];
  const kept = pruneHistory(calls, now, lifetimeMs);
  saveHistory(storage, kept);
  return kept;
}

/**
 * Stores the history, or removes it when it is empty. A full or refused storage leaves the
 * history in memory only.
 *
 * @param storage - Where it is kept, normally `sessionStorage`.
 * @param calls - The calls to keep.
 */
export function saveHistory(storage: Storage, calls: readonly CallRecord[]): void {
  try {
    if (calls.length === 0) storage.removeItem(historyStorageKey);
    else storage.setItem(historyStorageKey, JSON.stringify(calls));
  } catch {
    // Private windows and full storage refuse writes; the list then lasts until the page closes.
  }
}
