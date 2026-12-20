import { callReducer, initialCallState, type CallAction, type CallState } from './call-state';

/** Runs `actions` in order from the initial state. */
function run(...actions: CallAction[]): CallState {
  return actions.reduce(callReducer, initialCallState);
}

describe('callReducer', () => {
  it('starts idle', () => {
    expect(initialCallState).toEqual({ status: 'idle' });
  });

  it('connects, calls, rings, answers and hangs up', () => {
    expect(run({ type: 'connect' })).toEqual({ status: 'connecting' });
    expect(run({ type: 'connect' }, { type: 'connected' })).toEqual({ status: 'ready' });

    const calling = run({ type: 'connect' }, { type: 'connected' }, { type: 'call' });
    expect(calling).toEqual({ status: 'calling', ringing: false });
    expect(callReducer(calling, { type: 'progress' })).toEqual({
      status: 'calling',
      ringing: true,
    });

    const inCall = callReducer(calling, { type: 'answered', at: 1_000 });
    expect(inCall).toEqual({ status: 'in-call', muted: false, answeredAt: 1_000 });

    const ending = callReducer(inCall, { type: 'hang-up' });
    expect(ending).toEqual({ status: 'ending' });
    expect(callReducer(ending, { type: 'ended', reason: 'Terminated' })).toEqual({
      status: 'ready',
      lastEndReason: 'Terminated',
    });
  });

  it('toggles mute only during a call', () => {
    const inCall = run(
      { type: 'connect' },
      { type: 'connected' },
      { type: 'call' },
      { type: 'answered', at: 0 },
    );
    const muted = callReducer(inCall, { type: 'toggle-mute' });
    expect(muted).toMatchObject({ status: 'in-call', muted: true });
    expect(callReducer(muted, { type: 'toggle-mute' })).toMatchObject({ muted: false });

    const ready = run({ type: 'connect' }, { type: 'connected' });
    expect(callReducer(ready, { type: 'toggle-mute' })).toBe(ready);
  });

  it('goes back to idle with the reason when connecting fails', () => {
    expect(run({ type: 'connect' }, { type: 'failed', reason: 'Forbidden' })).toEqual({
      status: 'idle',
      error: 'Forbidden',
    });
  });

  it.each<CallAction>([
    { type: 'ended', reason: 'Busy Here' },
    { type: 'failed', reason: 'Busy Here' },
  ])('returns to ready when a call that was not answered gets $type', (action) => {
    const calling = run({ type: 'connect' }, { type: 'connected' }, { type: 'call' });
    expect(callReducer(calling, action)).toEqual({ status: 'ready', lastEndReason: 'Busy Here' });
  });

  it('returns to ready with the reason when the far end ends an answered call', () => {
    const inCall: CallState = { status: 'in-call', muted: false, answeredAt: 0 };
    expect(callReducer(inCall, { type: 'ended', reason: 'Normal Clearing' })).toEqual({
      status: 'ready',
      lastEndReason: 'Normal Clearing',
    });
  });

  it('can cancel a call before it is answered', () => {
    const calling = run({ type: 'connect' }, { type: 'connected' }, { type: 'call' });
    expect(callReducer(calling, { type: 'hang-up' })).toEqual({ status: 'ending' });
  });

  it.each<CallState>([
    { status: 'connecting' },
    { status: 'ready' },
    { status: 'calling', ringing: true },
    { status: 'in-call', muted: true, answeredAt: 0 },
    { status: 'ending' },
  ])('drops to idle from $status when the connection drops', (state) => {
    expect(callReducer(state, { type: 'disconnected', reason: 'WebSocket closed' })).toEqual({
      status: 'idle',
      error: 'WebSocket closed',
    });
  });

  it.each<[CallState, CallAction]>([
    [{ status: 'idle' }, { type: 'call' }],
    [{ status: 'connecting' }, { type: 'call' }],
    [{ status: 'ready' }, { type: 'connect' }],
    [{ status: 'ready' }, { type: 'hang-up' }],
    [{ status: 'calling', ringing: false }, { type: 'call' }],
    [
      { status: 'in-call', muted: false, answeredAt: 0 },
      { type: 'answered', at: 5 },
    ],
    [{ status: 'ending' }, { type: 'call' }],
  ])('ignores an action that does not fit the state (%o, %o)', (state, action) => {
    expect(callReducer(state, action)).toBe(state);
  });
});
