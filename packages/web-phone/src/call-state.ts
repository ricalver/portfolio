/**
 * The phone's call state machine: a pure reducer with no SIP library, React or DOM in it.
 * Adapters turn SIP events into {@link CallAction}s, and UIs render the {@link CallState}.
 *
 * @packageDocumentation
 */

/** Every state the phone can be in. */
export type CallState =
  /** Not connected. `error` says why, after a failed or dropped connection. */
  | { readonly status: 'idle'; readonly error?: string }
  /** Fetching credentials and opening the WebSocket. */
  | { readonly status: 'connecting' }
  /** Connected and able to call. `lastEndReason` says how the previous call ended. */
  | { readonly status: 'ready'; readonly lastEndReason?: string }
  /** Call placed; `ringing` turns true once the far end reports progress. */
  | { readonly status: 'calling'; readonly ringing: boolean }
  /** Call answered at `answeredAt` (milliseconds since the epoch). */
  | { readonly status: 'in-call'; readonly muted: boolean; readonly answeredAt: number }
  /** Hang-up sent, waiting for the call to end. */
  | { readonly status: 'ending' };

/** Every input to the state machine, from the user or from the SIP adapter. */
export type CallAction =
  | { readonly type: 'connect' }
  | { readonly type: 'connected' }
  | { readonly type: 'disconnected'; readonly reason: string }
  | { readonly type: 'call' }
  | { readonly type: 'progress' }
  | { readonly type: 'answered'; readonly at: number }
  | { readonly type: 'toggle-mute' }
  | { readonly type: 'hang-up' }
  | { readonly type: 'ended'; readonly reason: string }
  | { readonly type: 'failed'; readonly reason: string };

/** The state before anything happens. */
export const initialCallState: CallState = { status: 'idle' };

/**
 * Returns the state after `action`. An action that makes no sense in the current state,
 * such as `call` while already in a call, returns `state` unchanged.
 */
export function callReducer(state: CallState, action: CallAction): CallState {
  // A dropped connection ends everything, whatever the state.
  if (action.type === 'disconnected') {
    return { status: 'idle', error: action.reason };
  }

  switch (state.status) {
    case 'idle':
      return action.type === 'connect' ? { status: 'connecting' } : state;

    case 'connecting':
      if (action.type === 'connected') return { status: 'ready' };
      if (action.type === 'failed') return { status: 'idle', error: action.reason };
      return state;

    case 'ready':
      return action.type === 'call' ? { status: 'calling', ringing: false } : state;

    case 'calling':
      if (action.type === 'progress') return { status: 'calling', ringing: true };
      if (action.type === 'answered') {
        return { status: 'in-call', muted: false, answeredAt: action.at };
      }
      if (action.type === 'hang-up') return { status: 'ending' };
      if (action.type === 'ended' || action.type === 'failed') {
        return { status: 'ready', lastEndReason: action.reason };
      }
      return state;

    case 'in-call':
      if (action.type === 'toggle-mute') return { ...state, muted: !state.muted };
      if (action.type === 'hang-up') return { status: 'ending' };
      if (action.type === 'ended' || action.type === 'failed') {
        return { status: 'ready', lastEndReason: action.reason };
      }
      return state;

    case 'ending':
      if (action.type === 'ended' || action.type === 'failed') {
        return { status: 'ready', lastEndReason: action.reason };
      }
      return state;
  }
}
