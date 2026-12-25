/**
 * The phone's words, in one place so a host app can change any of them.
 *
 * @packageDocumentation
 */

import type { CallOutcome, CallProblem, CallState } from '@/apps/sip-phone/core/call-state';

/** Every string the phone shows or announces. */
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
  /** Status while the browser asks the visitor for the microphone. */
  readonly waitingForMicrophone: string;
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
  /** The button that opens the phone from its corner. */
  readonly open: string;
  /** Added to {@link PhoneLabels.open} while a call is going on. */
  readonly openInCall: string;
  /** The button that shrinks the phone back to its corner. */
  readonly minimize: string;
  /** The menu button's accessible name. */
  readonly menu: string;
  /** Menu item and dialog title: what this phone is. */
  readonly about: string;
  /** Menu item and dialog title: the phone's settings. */
  readonly settings: string;
  /** Menu item and dialog title: how to use the phone. */
  readonly help: string;
  /** The setting that shows or hides the hint beside the corner button. */
  readonly showHints: string;
  /** The address field's label. */
  readonly address: string;
  /** The address field's placeholder. */
  readonly addressPlaceholder: string;
  /** The button that opens the address suggestions. */
  readonly suggestions: string;
  /** In the suggestions when nothing matches what was typed. */
  readonly noSuggestions: string;
  /** The volume slider's accessible name. */
  readonly volume: string;
  /** The label of the keys sent so far during a call. */
  readonly keysSent: string;
  /** The microphone level meter's accessible name. */
  readonly microphoneLevel: string;
  /** The microphone notice's accessible name. */
  readonly microphoneNeeded: string;
  /** The notice's short text, shown on hover or focus. */
  readonly microphoneWhy: string;
  /** The notice's button that shows how to allow the microphone. */
  readonly microphoneHow: string;
  /** Messages that take turns beside the corner button, to get the phone noticed. */
  readonly hints: readonly string[];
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
  open: 'Open the phone',
  openInCall: ', call in progress',
  minimize: 'Minimize the phone',
  menu: 'Phone menu',
  about: 'About',
  settings: 'Settings',
  help: 'Help',
  showHints: 'Show the hint beside the phone button',
  address: 'Call',
  addressPlaceholder: 'sip:user@example.com…',
  suggestions: 'Show demo apps',
  noSuggestions: 'No demo app matches. You can still call this address.',
  volume: 'Volume',
  keysSent: 'Keys sent',
  microphoneLevel: 'Microphone level',
  microphoneNeeded: 'Microphone permission needed',
  microphoneWhy: 'This phone needs your microphone. The call starts once your browser allows it.',
  microphoneHow: 'How do I allow it?',
  hints: ['Try me!', 'IVR demo widget', 'Call an IVR from your browser'],
  ready: 'Ready to call.',
  connecting: 'Connecting…',
  waitingForMicrophone: 'Waiting for the microphone…',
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
    audio:
      'The call connected, but its audio could not get through. Check your network, then call again.',
    relay:
      'The phone could not reach its audio relay, so the call would have no sound. Check your network or firewall, then call again.',
    'no-webrtc':
      'That address does not take calls from browsers: its server has no SIP over secure WebSocket (WebRTC) endpoint.',
    'bad-address': 'That is not a SIP address. Try one like sip:user@example.com.',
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
      return state.phase === 'microphone' ? labels.waitingForMicrophone : labels.connecting;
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
