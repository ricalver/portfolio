/**
 * The phone card's words, in one place so a host app can change any of them.
 *
 * @packageDocumentation
 */

import type { CallOutcome, CallProblem, CallState } from '../core/call-state';

/** Every string the phone card shows or announces. */
export interface PhoneLabels {
  /** The call button. */
  readonly call: string;
  /** The hang-up button. */
  readonly hangUp: string;
  /** The mute button's accessible name; its pressed state says whether it is on. */
  readonly mute: string;
  /** Read before the call timer by screen readers. */
  readonly callLength: string;
  /** The dial pad's accessible name. */
  readonly dialPad: string;
  /** Status before the first call. */
  readonly ready: string;
  /** Status while connecting. */
  readonly connecting: string;
  /** Status once the call is placed. */
  readonly calling: string;
  /** Status while the far end rings. */
  readonly ringing: string;
  /** Status during a call; the timer follows it. */
  readonly inCall: string;
  /** Status while hanging up. */
  readonly ending: string;
  /** After the visitor hung up. */
  readonly endedByYou: string;
  /** After the far end hung up. */
  readonly endedByThem: string;
  /** What to tell the visitor for each problem. `{seconds}` is replaced when known. */
  readonly problems: Readonly<Record<CallProblem, string>>;
}

/** The phone card's words in American English. */
export const defaultLabels: PhoneLabels = {
  call: 'Call',
  hangUp: 'Hang up',
  mute: 'Mute',
  callLength: 'Call length',
  dialPad: 'Dial pad',
  ready: 'Ready to call.',
  connecting: 'Connecting…',
  calling: 'Calling…',
  ringing: 'Ringing…',
  inCall: 'Connected',
  ending: 'Hanging up…',
  endedByYou: 'Call ended.',
  endedByThem: 'The other side hung up.',
  problems: {
    'microphone-blocked':
      'The microphone is blocked. Allow it for this site in your browser, then call again.',
    'no-microphone': 'No microphone was found. Connect one, then call again.',
    busy: 'The phone is busy. Try again in {seconds} seconds.',
    unavailable: 'The phone is not available right now. Try again later.',
    connection: 'The connection dropped. Call again to reconnect.',
    failed: 'The call could not be completed. Try again.',
  },
};

/** The words for how the last call finished. */
function outcomeText(outcome: CallOutcome, labels: PhoneLabels): string {
  if (outcome.kind === 'ended')
    return outcome.by === 'you' ? labels.endedByYou : labels.endedByThem;
  const text = labels.problems[outcome.problem];
  if (outcome.retryAfterSeconds !== undefined) {
    return text.replace(
      '{seconds}',
      new Intl.NumberFormat('en-US').format(outcome.retryAfterSeconds),
    );
  }
  // Without a wait to show, drop the sentence that would hold it.
  return text.replace(/\s*[^.]*\{seconds\}[^.]*\./, '').trim() || text;
}

/**
 * The status line for a state, without the call timer.
 *
 * @param state - Where the call is.
 * @param labels - The words to use.
 * @returns One short sentence.
 */
export function statusText(state: CallState, labels: PhoneLabels): string {
  switch (state.status) {
    case 'idle':
      return state.last === undefined ? labels.ready : outcomeText(state.last, labels);
    case 'connecting':
      return labels.connecting;
    case 'calling':
      return state.ringing ? labels.ringing : labels.calling;
    case 'in-call':
      return labels.inCall;
    case 'ending':
      return labels.ending;
  }
}

/**
 * Formats a call's length as `m:ss`, or `h:mm:ss` past an hour.
 *
 * @param seconds - Whole seconds since the call was answered.
 * @returns The length, such as `1:05`.
 */
export function formatDuration(seconds: number): string {
  const two = new Intl.NumberFormat('en-US', { minimumIntegerDigits: 2 });
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = two.format(whole % 60);
  return hours > 0 ? `${hours}:${two.format(minutes)}:${rest}` : `${minutes}:${rest}`;
}
