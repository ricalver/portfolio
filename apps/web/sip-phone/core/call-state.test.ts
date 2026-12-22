import { callReducer, initialCallState, type CallAction, type CallState } from './call-state';

/** Runs `actions` in order from the initial state. */
function run(...actions: CallAction[]): CallState {
  return actions.reduce(callReducer, initialCallState);
}

const answered: CallAction[] = [
  { type: 'start' },
  { type: 'connected' },
  { type: 'answered', at: 1_000 },
];

describe('callReducer', () => {
  it('starts idle', () => {
    expect(initialCallState).toEqual({ status: 'idle' });
  });

  it('connects, calls, rings, answers and hangs up', () => {
    expect(run({ type: 'start' })).toEqual({ status: 'connecting' });
    const calling = run({ type: 'start' }, { type: 'connected' });
    expect(calling).toEqual({ status: 'calling', ringing: false });
    expect(callReducer(calling, { type: 'progress' })).toEqual({
      status: 'calling',
      ringing: true,
    });

    const inCall = run(...answered);
    expect(inCall).toEqual({ status: 'in-call', muted: false, answeredAt: 1_000 });

    const ending = callReducer(inCall, { type: 'hang-up' });
    expect(ending).toEqual({ status: 'ending' });
    expect(callReducer(ending, { type: 'ended', by: 'you' })).toEqual({
      status: 'idle',
      last: { kind: 'ended', by: 'you' },
    });
  });

  it('goes idle when the far end hangs up', () => {
    expect(run(...answered, { type: 'ended', by: 'them' })).toEqual({
      status: 'idle',
      last: { kind: 'ended', by: 'them' },
    });
  });

  it('can start another call after one ends', () => {
    expect(run(...answered, { type: 'ended', by: 'them' }, { type: 'start' })).toEqual({
      status: 'connecting',
    });
  });

  it('toggles mute only during a call', () => {
    const inCall = run(...answered);
    const muted = callReducer(inCall, { type: 'toggle-mute' });
    expect(muted).toEqual({ status: 'in-call', muted: true, answeredAt: 1_000 });
    expect(callReducer(muted, { type: 'toggle-mute' })).toEqual(inCall);

    const calling = run({ type: 'start' }, { type: 'connected' });
    expect(callReducer(calling, { type: 'toggle-mute' })).toBe(calling);
  });

  it.each<[string, CallAction[]]>([
    ['connecting', [{ type: 'start' }]],
    ['calling', [{ type: 'start' }, { type: 'connected' }]],
    ['in a call', answered],
    ['ending', [...answered, { type: 'hang-up' }]],
  ])('reports a failure while %s and goes idle', (_name, actions) => {
    expect(run(...actions, { type: 'failed', problem: 'connection' })).toEqual({
      status: 'idle',
      last: { kind: 'failed', problem: 'connection' },
    });
  });

  it('keeps how long to wait when the server is busy', () => {
    expect(
      run({ type: 'start' }, { type: 'failed', problem: 'busy', retryAfterSeconds: 12 }),
    ).toEqual({ status: 'idle', last: { kind: 'failed', problem: 'busy', retryAfterSeconds: 12 } });
  });

  it('can hang up while still connecting', () => {
    const ending = run({ type: 'start' }, { type: 'hang-up' });
    expect(ending).toEqual({ status: 'ending' });
    expect(callReducer(ending, { type: 'ended', by: 'you' })).toEqual({
      status: 'idle',
      last: { kind: 'ended', by: 'you' },
    });
  });

  it.each<[string, CallAction[], CallAction]>([
    ['start during a call', answered, { type: 'start' }],
    ['an answer before the call is placed', [{ type: 'start' }], { type: 'answered', at: 5 }],
    ['progress during a call', answered, { type: 'progress' }],
    ['an end while idle', [], { type: 'ended', by: 'them' }],
    ['a failure while idle', [], { type: 'failed', problem: 'failed' }],
    ['a second hang-up', [...answered, { type: 'hang-up' }], { type: 'hang-up' }],
  ])('ignores %s', (_name, before, action) => {
    const state = run(...before);
    expect(callReducer(state, action)).toBe(state);
  });
});
