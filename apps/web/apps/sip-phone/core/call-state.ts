/**
 * The phone's call state machine: a pure reducer with no SIP library, React or DOM in it.
 * Adapters turn SIP events into {@link CallAction}s, and UIs render the {@link CallState}.
 *
 * Each call gets its own connection: the phone connects, places one call, and is idle again
 * once it ends. (The SIP bridge admits a connection once and carries one call on it.) The one
 * exception is an app that calls back (ADR 0044): once its call ends, the phone `waiting`s on
 * the same connection, rings (`incoming`) when the callback comes, and is `answering` once the
 * visitor takes it.
 *
 * @packageDocumentation
 */

/** Why a call could not be placed or was cut off. */
export type CallProblem =
  /** The visitor, or the browser's settings, refused the microphone. */
  | 'microphone-blocked'
  /** The browser found no microphone. */
  | 'no-microphone'
  /** The site or the server is taking no more calls for now; try again later. */
  | 'busy'
  /** The phone is switched off, or the server could not be reached. */
  | 'unavailable'
  /** The connection dropped. */
  | 'connection'
  /** The audio relay gave the call no address, so it could carry no sound. */
  | 'relay'
  /**
   * Like `relay`, while the relay is on a loopback address, which some browsers (Firefox 143 and
   * later) leave out of ICE. Only a local test stack does that.
   */
  | 'loopback-relay'
  /** The call was answered, but its audio could not get through. */
  | 'audio'
  /**
   * The far end's own server never opened a SIP WebSocket, so it takes no calls from browsers
   * (WebRTC). Only reported for sessions marked `direct`.
   */
  | 'no-webrtc'
  /** The address typed is not a SIP address the phone can call. */
  | 'bad-address'
  /** Anything else: the call was refused, or the audio could not be set up. */
  | 'failed';

/** How the last call finished, shown while the phone is idle again. */
export type CallOutcome =
  | { readonly kind: 'ended'; readonly by: 'you' | 'them' }
  | {
      readonly kind: 'failed';
      readonly problem: CallProblem;
      /** Seconds until another call may work, when the server said. */
      readonly retryAfterSeconds?: number;
    };

/** Every state the phone can be in. */
export type CallState =
  /** No call. `last` says how the previous one finished, if there was one. */
  | { readonly status: 'idle'; readonly last?: CallOutcome }
  /**
   * Getting ready to call: first waiting for the microphone (`microphone`), then getting a call
   * token and opening the connection (`network`). No call is placed before the microphone.
   */
  | { readonly status: 'connecting'; readonly phase: 'microphone' | 'network' }
  /** Call placed; `ringing` turns true once the far end reports progress. */
  | { readonly status: 'calling'; readonly ringing: boolean }
  /** Call answered at `answeredAt` (milliseconds since the epoch). */
  | { readonly status: 'in-call'; readonly muted: boolean; readonly answeredAt: number }
  /** Hang-up sent, waiting for the call to end. */
  | { readonly status: 'ending' }
  /** The app hung up and will call back at about `dueAt` (milliseconds since the epoch). */
  | { readonly status: 'waiting'; readonly dueAt: number }
  /** The callback is ringing. */
  | { readonly status: 'incoming' }
  /** The visitor answered the callback; waiting for its audio to connect. */
  | { readonly status: 'answering' };

/** Every input to the state machine, from the visitor or from the SIP adapter. */
export type CallAction =
  | { readonly type: 'start' }
  | { readonly type: 'microphone-ready' }
  | { readonly type: 'connected' }
  | { readonly type: 'progress' }
  | {
      readonly type: 'answered';
      readonly at: number;
      /** True when the visitor muted before the answer, so the call starts muted. */
      readonly muted?: boolean;
    }
  | { readonly type: 'toggle-mute' }
  | { readonly type: 'hang-up' }
  | { readonly type: 'awaiting-callback'; readonly dueAt: number }
  | { readonly type: 'incoming' }
  | { readonly type: 'answer' }
  | { readonly type: 'ended'; readonly by: 'you' | 'them' }
  | {
      readonly type: 'failed';
      readonly problem: CallProblem;
      readonly retryAfterSeconds?: number;
    };

/** The state before anything happens. */
export const initialCallState: CallState = { status: 'idle' };

/** The idle state after a failure. */
function failedWith(action: Extract<CallAction, { type: 'failed' }>): CallState {
  const last: CallOutcome =
    action.retryAfterSeconds === undefined
      ? { kind: 'failed', problem: action.problem }
      : { kind: 'failed', problem: action.problem, retryAfterSeconds: action.retryAfterSeconds };
  return { status: 'idle', last };
}

/**
 * Returns the state after `action`. An action that makes no sense in the current state,
 * such as `start` during a call, returns `state` unchanged.
 *
 * @param state - The current state.
 * @param action - What happened.
 * @returns The next state.
 */
export function callReducer(state: CallState, action: CallAction): CallState {
  if (state.status === 'idle') {
    return action.type === 'start' ? { status: 'connecting', phase: 'microphone' } : state;
  }
  // Once a call is under way, an end or a failure always returns the phone to idle.
  if (action.type === 'ended') return { status: 'idle', last: { kind: 'ended', by: action.by } };
  if (action.type === 'failed') return failedWith(action);

  switch (state.status) {
    case 'connecting':
      if (action.type === 'microphone-ready' && state.phase === 'microphone') {
        return { status: 'connecting', phase: 'network' };
      }
      if (action.type === 'connected' && state.phase === 'network') {
        return { status: 'calling', ringing: false };
      }
      if (action.type === 'hang-up') return { status: 'ending' };
      return state;

    case 'calling':
      if (action.type === 'progress') return { status: 'calling', ringing: true };
      if (action.type === 'awaiting-callback') return { status: 'waiting', dueAt: action.dueAt };
      if (action.type === 'answered') {
        return { status: 'in-call', muted: action.muted === true, answeredAt: action.at };
      }
      if (action.type === 'hang-up') return { status: 'ending' };
      return state;

    case 'in-call':
      if (action.type === 'toggle-mute') return { ...state, muted: !state.muted };
      if (action.type === 'hang-up') return { status: 'ending' };
      if (action.type === 'awaiting-callback') return { status: 'waiting', dueAt: action.dueAt };
      return state;

    case 'waiting':
      if (action.type === 'incoming') return { status: 'incoming' };
      if (action.type === 'hang-up') return { status: 'ending' };
      return state;

    case 'incoming':
      if (action.type === 'answer') return { status: 'answering' };
      if (action.type === 'hang-up') return { status: 'ending' };
      return state;

    case 'answering':
      if (action.type === 'answered') {
        return { status: 'in-call', muted: action.muted === true, answeredAt: action.at };
      }
      if (action.type === 'hang-up') return { status: 'ending' };
      return state;

    case 'ending':
      return state;
  }
}
