/**
 * Tests for the JsSIP adapter against a fake JsSIP: what it asks JsSIP for, and how it reports
 * what JsSIP tells it.
 *
 * @packageDocumentation
 */

import { C } from 'jssip';
import type { PhoneSession, SipAdapterEvent } from '../core/sip-adapter';
import { JsSipAdapter, causeProblem, microphoneProblem, type JsSipModule } from './jssip';

const session: PhoneSession = {
  webSocketUrl: 'wss://phone.example.com/sip?token=abc',
  iceServers: [{ urls: 'turn:phone.example.com:3478', username: 'u', credential: 'c' }],
  relayOnly: true,
  target: 'sip:ivr@phone.example.com',
};

type Handler = (event: { originator: 'local' | 'remote'; cause: string }) => void;

/** A fake JsSIP session: records calls, and lets the test fire its events. */
class FakeSession {
  handlers: Record<string, Handler> = {};
  established = false;
  ended = false;
  readonly dtmf: [string, unknown][] = [];
  readonly mutes: string[] = [];
  terminated = 0;
  readonly connection = { getReceivers: () => [{ track: { kind: 'audio' } }] };
  isEstablished = () => this.established;
  isEnded = () => this.ended;
  sendDTMF = (tone: string, options: unknown) => this.dtmf.push([tone, options]);
  mute = () => this.mutes.push('mute');
  unmute = () => this.mutes.push('unmute');
  terminate = () => (this.terminated += 1);
  fire(name: string, originator: 'local' | 'remote' = 'remote', cause = '') {
    this.handlers[name]?.({ originator, cause });
  }
}

/** A fake JsSIP UA and module. */
function fakeJsSip() {
  const made: { config: Record<string, unknown>; ua: FakeUa }[] = [];
  const sockets: string[] = [];
  const calls: { target: string; options: Record<string, unknown>; session: FakeSession }[] = [];
  class FakeUa {
    readonly on_: Record<string, () => void> = {};
    started = false;
    stopped = false;
    constructor(config: Record<string, unknown>) {
      made.push({ config, ua: this });
    }
    on(name: string, handler: () => void) {
      this.on_[name] = handler;
      return this;
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
    }
    removeAllListeners() {
      return this;
    }
    call(target: string, options: Record<string, unknown>) {
      const fake = new FakeSession();
      fake.handlers = options.eventHandlers as Record<string, Handler>;
      calls.push({ target, options, session: fake });
      return fake;
    }
  }
  class FakeSocket {
    constructor(url: string) {
      sockets.push(url);
    }
  }
  const jsSip = { UA: FakeUa, WebSocketInterface: FakeSocket, C } as unknown as JsSipModule;
  return { jsSip, made, sockets, calls };
}

/** A microphone stream whose tracks remember being stopped. */
function microphone() {
  const track = { stopped: false, stop: () => (track.stopped = true) };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

/** Lets pending promises in the adapter run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setUp(getUserMedia?: () => Promise<MediaStream>) {
  const jssip = fakeJsSip();
  const mic = microphone();
  const adapter = new JsSipAdapter({
    loadJsSip: () => Promise.resolve(jssip.jsSip),
    getUserMedia: getUserMedia ?? (() => Promise.resolve(mic.stream)),
  });
  const events: SipAdapterEvent[] = [];
  adapter.subscribe((event) => events.push(event));
  return { adapter, jssip, mic, events };
}

/** Starts a call and lets JsSIP connect. */
async function placed() {
  const setup = setUp();
  setup.adapter.start(session);
  await settle();
  setup.jssip.made[0]?.ua.on_.connected?.();
  const call = setup.jssip.calls[0];
  if (call === undefined) throw new Error('no call placed');
  return { ...setup, call };
}

beforeAll(() => {
  // jsdom has no MediaStream; the adapter only needs addTrack.
  vi.stubGlobal(
    'MediaStream',
    class {
      readonly tracks: unknown[] = [];
      addTrack(track: unknown) {
        this.tracks.push(track);
      }
    },
  );
});

describe('JsSipAdapter', () => {
  it('connects without registering or session timers, then calls with relay-only ICE', async () => {
    const { jssip, call, events } = await placed();
    expect(jssip.sockets).toEqual([session.webSocketUrl]);
    expect(jssip.made[0]?.config).toMatchObject({
      uri: 'sip:visitor@phone.example.com',
      register: false,
      session_timers: false,
    });
    expect(call.target).toBe('sip:ivr@phone.example.com');
    expect(call.options.pcConfig).toEqual({
      iceServers: session.iceServers,
      iceTransportPolicy: 'relay',
    });
    expect(events).toEqual([{ type: 'connected' }]);
  });

  it('reports progress, the answer with the far end audio, and the end', async () => {
    const { call, events, mic, jssip } = await placed();
    call.session.fire('progress');
    call.session.fire('confirmed');
    call.session.fire('ended', 'remote', C.causes.BYE);
    expect(events.map((event) => event.type)).toEqual([
      'connected',
      'progress',
      'answered',
      'ended',
    ]);
    expect(events.at(-1)).toEqual({ type: 'ended', by: 'them' });
    expect(mic.track.stopped).toBe(true);
    expect(jssip.made[0]?.ua.stopped).toBe(true);
  });

  it('hangs up with JsSIP during a call, and counts the cancel as the visitor hanging up', async () => {
    const { adapter, call, events } = await placed();
    adapter.hangUp();
    expect(call.session.terminated).toBe(1);
    call.session.fire('failed', 'local', C.causes.CANCELED);
    expect(events.at(-1)).toEqual({ type: 'ended', by: 'you' });
  });

  it('ends at once when hung up before JsSIP connects', async () => {
    const { adapter, events, jssip, mic } = setUp();
    adapter.start(session);
    adapter.hangUp();
    await settle();
    expect(events).toEqual([{ type: 'ended', by: 'you' }]);
    expect(jssip.made).toEqual([]);
    // The microphone arrived after the hang-up, and is let go at once.
    expect(mic.track.stopped).toBe(true);
  });

  it.each([
    ['NotAllowedError', 'microphone-blocked'],
    ['NotFoundError', 'no-microphone'],
  ])('reports a %s from the microphone as %s, without connecting', async (name, problem) => {
    const { adapter, events, jssip } = setUp(() =>
      Promise.reject(Object.assign(new Error('no'), { name })),
    );
    adapter.start(session);
    await settle();
    expect(events).toEqual([{ type: 'failed', problem }]);
    expect(jssip.made).toEqual([]);
  });

  it('reports a dropped connection', async () => {
    const { jssip, events } = await placed();
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'connection' });
  });

  it('reports a busy IVR', async () => {
    const { call, events } = await placed();
    call.session.fire('failed', 'remote', C.causes.BUSY);
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'busy' });
  });

  it('reports nothing after the call is over', async () => {
    const { call, events, jssip } = await placed();
    call.session.fire('ended', 'local', C.causes.BYE);
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events).toEqual([{ type: 'connected' }, { type: 'ended', by: 'you' }]);
  });

  it('sends RFC 4733 digits only on an answered call, and only real keys', async () => {
    const { adapter, call } = await placed();
    adapter.sendDtmf('1');
    call.session.established = true;
    adapter.sendDtmf('1');
    adapter.sendDtmf('D');
    adapter.sendDtmf('x');
    adapter.sendDtmf('12');
    expect(call.session.dtmf).toEqual([
      ['1', { transportType: C.DTMF_TRANSPORT.RFC2833, duration: 160 }],
      ['D', { transportType: C.DTMF_TRANSPORT.RFC2833, duration: 160 }],
    ]);
  });

  it('mutes and unmutes the audio', async () => {
    const { adapter, call } = await placed();
    adapter.setMuted(true);
    adapter.setMuted(false);
    expect(call.session.mutes).toEqual(['mute', 'unmute']);
  });

  it('stops everything on close, without another event', async () => {
    const { adapter, events, jssip, mic } = await placed();
    adapter.close();
    expect(mic.track.stopped).toBe(true);
    expect(jssip.made[0]?.ua.stopped).toBe(true);
    expect(events).toEqual([{ type: 'connected' }]);
  });
});

describe('problem mapping', () => {
  it.each([
    [C.causes.USER_DENIED_MEDIA_ACCESS, 'microphone-blocked'],
    [C.causes.CONNECTION_ERROR, 'connection'],
    [C.causes.RTP_TIMEOUT, 'connection'],
    [C.causes.UNAVAILABLE, 'busy'],
    [C.causes.REJECTED, 'failed'],
  ])('maps %s to %s', (cause, problem) => {
    expect(causeProblem(cause, C.causes)).toBe(problem);
  });

  it('maps any other microphone error to failed', () => {
    expect(microphoneProblem(new Error('odd'))).toBe('failed');
    expect(microphoneProblem('not even an error')).toBe('failed');
  });
});
