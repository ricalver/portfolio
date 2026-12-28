/**
 * Tests for the JsSIP adapter against a fake JsSIP: what it asks JsSIP for, and how it reports
 * what JsSIP tells it.
 *
 * @packageDocumentation
 */

import { C } from 'jssip';
import type { Socket } from 'jssip/lib/Socket';
import type { PhoneSession, SipAdapterEvent, SipTraffic } from '@/apps/sip-phone/core/sip-adapter';
import {
  JsSipAdapter,
  loopbackRelayBug,
  readBridgeCopy,
  TrafficSocket,
  causeProblem,
  microphoneProblem,
  type JsSipModule,
} from '@/apps/sip-phone/adapters/jssip';

const session: PhoneSession = {
  webSocketUrl: 'wss://phone.example.com/sip?token=abc',
  iceServers: [{ urls: 'turn:phone.example.com:3478', username: 'u', credential: 'c' }],
  relayOnly: true,
  target: 'sip:ivr@phone.example.com',
};

type Originator = 'local' | 'remote' | 'system';
type Handler = (event: { originator: Originator; cause: string }) => void;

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
  readonly terminatedWith: unknown[] = [];
  readonly answeredWith: unknown[] = [];
  terminate: (options?: unknown) => void = (options) => {
    this.terminated += 1;
    this.terminatedWith.push(options);
  };
  answer = (options: unknown) => this.answeredWith.push(options);
  on(name: string, handler: Handler) {
    this.handlers[name] = handler;
    return this;
  }
  fire(name: string, originator: Originator = 'remote', cause = '') {
    this.handlers[name]?.({ originator, cause });
  }
}

/** A fake JsSIP UA and module. */
function fakeJsSip() {
  const made: { config: Record<string, unknown>; ua: FakeUa }[] = [];
  const sockets: string[] = [];
  const calls: { target: string; options: Record<string, unknown>; session: FakeSession }[] = [];
  class FakeUa {
    readonly on_: Record<string, (event?: unknown) => void> = {};
    started = false;
    stopped = false;
    constructor(config: Record<string, unknown>) {
      made.push({ config, ua: this });
    }
    on(name: string, handler: (event?: unknown) => void) {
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
  const socketObjects: { ondata?: (data: string) => void }[] = [];
  class FakeSocket {
    ondata?: (data: string) => void;
    constructor(url: string) {
      sockets.push(url);
      socketObjects.push(this);
    }
  }
  const jsSip = { UA: FakeUa, WebSocketInterface: FakeSocket, C } as unknown as JsSipModule;
  return { jsSip, made, sockets, socketObjects, calls };
}

/** A microphone stream whose tracks remember being stopped. */
function microphone() {
  const track = { stopped: false, stop: () => (track.stopped = true) };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

/** Lets pending promises in the adapter run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setUp(getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
  const jssip = fakeJsSip();
  const mic = microphone();
  const adapter = new JsSipAdapter({
    loadJsSip: () => Promise.resolve(jssip.jsSip),
    getUserMedia: getUserMedia ?? (() => Promise.resolve(mic.stream)),
    audioTimeoutMs: 1000,
    relayTimeoutMs: 500,
  });
  const events: SipAdapterEvent[] = [];
  adapter.subscribe((event) => events.push(event));
  return { adapter, jssip, mic, events };
}

/** Starts a call and lets JsSIP connect. */
async function placed(phoneSession: PhoneSession = session) {
  const setup = setUp();
  setup.adapter.start(phoneSession);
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

  it('listens for Asterisk’s MESSAGE summaries, so JsSIP answers them with a 200', async () => {
    const { jssip } = await placed();
    expect(jssip.made[0]?.ua.on_.newMessage).toBeTypeOf('function');
  });

  it('fails with a bad address when the WebSocket URL is not one', async () => {
    const { adapter, events } = setUp();
    adapter.start({ ...session, webSocketUrl: 'wss://example.com:99999/' });
    await settle();
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'bad-address' });
  });

  it('reports a dropped connection', async () => {
    const { jssip, events } = await placed();
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'connection' });
  });

  it('says the far end takes no browser calls when its own server never opens the WebSocket', async () => {
    const { adapter, jssip, events } = setUp();
    adapter.start({ ...session, direct: true });
    await settle();
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events).toEqual([{ type: 'failed', problem: 'no-webrtc' }]);
  });

  it('reports a bridge that never opens the WebSocket as a connection problem', async () => {
    const { adapter, jssip, events } = setUp();
    adapter.start(session);
    await settle();
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events).toEqual([{ type: 'failed', problem: 'connection' }]);
  });

  it('reports a direct call whose WebSocket drops after opening as a connection problem', async () => {
    const { jssip, events } = await placed({ ...session, direct: true });
    jssip.made[0]?.ua.on_.disconnected?.();
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'connection' });
  });

  // JsSIP tells its transactions first, so the call ends before the UA says it is disconnected.
  it.each([
    ['before the answer', 'failed', C.causes.CANCELED],
    ['during the call', 'ended', C.causes.CONNECTION_ERROR],
  ])(
    'reports a connection that drops %s, though JsSIP ends the call first',
    async (_, name, cause) => {
      const { call, events, jssip } = await placed();
      call.session.fire(name, 'local', cause);
      jssip.made[0]?.ua.on_.disconnected?.();
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'connection' });
    },
  );

  it('reports a call that JsSIP ends for a reason of its own as failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { call, events } = await placed();
    call.session.fire('failed', 'system', C.causes.WEBRTC_ERROR);
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'failed' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(C.causes.WEBRTC_ERROR));
    warn.mockRestore();
  });

  it('reports a busy IVR', async () => {
    const { call, events } = await placed();
    call.session.fire('failed', 'remote', C.causes.BUSY);
    expect(events.at(-1)).toEqual({ type: 'failed', problem: 'busy' });
  });

  it('writes the far end’s fingerprint hash name in lower case, which Firefox 162.0.1 needs', async () => {
    const { call } = await placed();
    const sdp = call.session.handlers.sdp as
      ((event: { originator: string; type: string; sdp: string }) => void) | undefined;
    const answer = {
      originator: 'remote',
      type: 'answer',
      sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 0\r\na=fingerprint:SHA-256 AB:CD\r\n',
    };
    sdp?.(answer);
    expect(answer.sdp).toBe(
      'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 0\r\na=fingerprint:sha-256 AB:CD\r\n',
    );
    const offer = { originator: 'local', type: 'offer', sdp: 'a=fingerprint:SHA-256 AB:CD' };
    sdp?.(offer);
    expect(offer.sdp).toBe('a=fingerprint:SHA-256 AB:CD');
  });

  it('leaves the browser’s reason for refusing the answer in the console', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { call } = await placed();
    const refused = call.session.handlers['peerconnection:setremotedescriptionfailed'] as
      ((error: unknown) => void) | undefined;
    refused?.(new DOMException('Unsupported media line', 'OperationError'));
    expect(warn).toHaveBeenCalledWith(
      'The browser refused the answer: OperationError: Unsupported media line',
    );
    warn.mockRestore();
  });

  it('reports nothing after the call is over', async () => {
    const { adapter, call, events, jssip } = await placed();
    adapter.hangUp();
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
    [C.causes.RTP_TIMEOUT, 'audio'],
    [C.causes.UNAVAILABLE, 'busy'],
    [C.causes.REJECTED, 'failed'],
  ])('maps %s to %s', (cause, problem) => {
    expect(causeProblem(cause, C.causes)).toBe(problem);
  });

  it('maps any other microphone error to failed', () => {
    expect(microphoneProblem(new Error('odd'))).toBe('failed');
    expect(microphoneProblem('not even an error')).toBe('failed');
  });

  it('asks for the microphone on its own, once, and uses it for the call', async () => {
    const mic = microphone();
    const getUserMedia = vi.fn(() => Promise.resolve(mic.stream));
    const { adapter, jssip } = setUp(getUserMedia);
    await expect(adapter.requestMicrophone()).resolves.toBe(mic.stream);
    adapter.start(session);
    await settle();
    jssip.made[0]?.ua.on_.connected?.();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(jssip.calls[0]?.options.mediaStream).toBe(mic.stream);
  });

  it('asks for the default microphone, or exactly the one the visitor chose', async () => {
    const mic = microphone();
    const getUserMedia = vi.fn((_constraints: MediaStreamConstraints) =>
      Promise.resolve(mic.stream),
    );
    await setUp(getUserMedia).adapter.requestMicrophone();
    await setUp(getUserMedia).adapter.requestMicrophone({ deviceId: 'usb-headset' });
    expect(getUserMedia.mock.calls.map(([constraints]) => constraints)).toEqual([
      { audio: true, video: false },
      { audio: { deviceId: { exact: 'usb-headset' } }, video: false },
    ]);
  });

  it('rejects the microphone request with the problem', async () => {
    const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    const { adapter } = setUp(() => Promise.reject(denied));
    await expect(adapter.requestMicrophone()).rejects.toMatchObject({
      problem: 'microphone-blocked',
    });
  });

  describe('audio path', () => {
    /** A fake peer connection the test moves through ICE and signaling states. */
    class FakeConnection extends EventTarget {
      iceConnectionState = 'new';
      signalingState = 'have-local-offer';
      move(ice: string, signaling = this.signalingState) {
        this.iceConnectionState = ice;
        this.signalingState = signaling;
        this.dispatchEvent(new Event('signalingstatechange'));
        this.dispatchEvent(new Event('iceconnectionstatechange'));
      }
    }

    async function withConnection() {
      const setup = await placed();
      const connection = new FakeConnection();
      const handlers = setup.call.session.handlers as unknown as Record<
        string,
        (event: { peerconnection: FakeConnection }) => void
      >;
      handlers.peerconnection?.({ peerconnection: connection });
      return { ...setup, connection };
    }

    afterEach(() => vi.useRealTimers());

    it('ends the call when ICE fails', async () => {
      const { call, connection, events } = await withConnection();
      call.session.terminate = () => {
        call.session.terminated += 1;
        call.session.fire('ended', 'local');
      };
      connection.move('failed', 'stable');
      expect(call.session.terminated).toBe(1);
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'audio' });
    });

    // JsSIP's own listener is on the connection before the adapter's, and hangs up there.
    it.each([
      ['during the call', 'ended', C.causes.RTP_TIMEOUT],
      ['before the answer', 'failed', C.causes.CANCELED],
    ])('blames the audio when JsSIP hangs up first, %s', async (_, name, cause) => {
      const { call, events } = await placed();
      const connection = new FakeConnection();
      connection.addEventListener('iceconnectionstatechange', () => {
        if (connection.iceConnectionState === 'failed') call.session.fire(name, 'local', cause);
      });
      const handlers = call.session.handlers as unknown as Record<
        string,
        (event: { peerconnection: FakeConnection }) => void
      >;
      handlers.peerconnection?.({ peerconnection: connection });
      connection.move('failed');
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'audio' });
    });

    it('ends the call when the audio has not connected soon after the answer', async () => {
      const { call, connection, events } = await withConnection();
      vi.useFakeTimers();
      connection.move('checking', 'stable');
      vi.advanceTimersByTime(999);
      expect(call.session.terminated).toBe(0);
      vi.advanceTimersByTime(1);
      expect(call.session.terminated).toBe(1);
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'audio' });
    });

    it('leaves a call alone once its audio connects', async () => {
      const { call, connection, events } = await withConnection();
      vi.useFakeTimers();
      connection.move('checking', 'stable');
      connection.move('connected');
      vi.advanceTimersByTime(5000);
      expect(call.session.terminated).toBe(0);
      expect(events.some((event) => event.type === 'failed')).toBe(false);
    });
  });

  describe('offer', () => {
    /** Hands the call a gathered candidate of `type`; returns how often JsSIP was told to send. */
    function gather(call: Awaited<ReturnType<typeof placed>>['call'], type: string) {
      const handlers = call.session.handlers as unknown as Record<
        string,
        (event: { candidate: { type: string }; ready: () => void }) => void
      >;
      const ready = vi.fn();
      handlers.icecandidate?.({ candidate: { type }, ready });
      return ready;
    }

    afterEach(() => vi.useRealTimers());

    it('sends the INVITE on the first relay address, without waiting for gathering to end', async () => {
      const { call } = await placed();
      expect(gather(call, 'host')).not.toHaveBeenCalled();
      expect(gather(call, 'relay')).toHaveBeenCalledOnce();
    });

    it('ends the call when the relay gives no address in time', async () => {
      // The relay timer starts with the call, so the clock is faked first; it still moves on its
      // own, so the adapter's own awaits settle.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { call, events } = await placed();
      // Like JsSIP, terminating an unanswered call reports it canceled at once.
      call.session.terminate = () => {
        call.session.terminated += 1;
        call.session.fire('failed', 'local', C.causes.CANCELED);
      };
      gather(call, 'host');
      vi.advanceTimersByTime(300);
      expect(call.session.terminated).toBe(0);
      vi.advanceTimersByTime(200);
      expect(call.session.terminated).toBe(1);
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'relay' });
    });

    it('leaves the call alone once it has offered a relay address', async () => {
      const { call, events } = await placed();
      vi.useFakeTimers();
      gather(call, 'relay');
      vi.advanceTimersByTime(5000);
      expect(call.session.terminated).toBe(0);
      expect(events.some((event) => event.type === 'failed')).toBe(false);
    });

    it('says a loopback relay is the likely cause, and links the browser bug, when the relay gives no address', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { call, events } = await placed({
        ...session,
        iceServers: [
          { urls: ['turn:127.0.0.1:3478?transport=udp'], username: 'u', credential: 'c' },
        ],
      });
      gather(call, 'host');
      vi.advanceTimersByTime(500);
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'loopback-relay' });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(loopbackRelayBug));
      warn.mockRestore();
    });

    it('ends the call at once when gathering ends without a relay address', async () => {
      const { call, events } = await placed();
      const connection = Object.assign(new EventTarget(), { iceGatheringState: 'gathering' });
      const handlers = call.session.handlers as unknown as Record<
        string,
        (event: { peerconnection: EventTarget }) => void
      >;
      handlers.peerconnection?.({ peerconnection: connection });
      gather(call, 'host');
      connection.iceGatheringState = 'complete';
      connection.dispatchEvent(new Event('icegatheringstatechange'));
      expect(call.session.terminated).toBe(1);
      expect(events.at(-1)).toEqual({ type: 'failed', problem: 'relay' });
    });

    it('sends at once without a relay, and never fails for want of one', async () => {
      const { call, events } = await placed({ ...session, iceServers: [], relayOnly: false });
      expect(gather(call, 'host')).toHaveBeenCalledOnce();
      vi.useFakeTimers();
      vi.advanceTimersByTime(5000);
      expect(events.some((event) => event.type === 'failed')).toBe(false);
    });
  });
});

/** A JsSIP socket that remembers what it was asked to send. */
function innerSocket() {
  const sent: unknown[] = [];
  const socket = {
    url: 'wss://phone.example.com/sip',
    sip_uri: 'sip:phone.example.com;transport=ws',
    via_transport: 'WSS',
    connect: vi.fn(),
    disconnect: vi.fn(),
    send: (message: unknown) => {
      sent.push(message);
      return true;
    },
    isConnected: () => true,
    isConnecting: () => false,
    onconnect: () => undefined,
    ondisconnect: () => undefined,
    ondata: () => undefined,
  } as Socket;
  return { socket, sent };
}

describe('a call without a microphone', () => {
  it('sends silence, asks the browser for nothing, and stops the silence when it ends', async () => {
    const getUserMedia = vi.fn();
    const stopped = vi.fn();
    const silent = { getTracks: () => [] } as unknown as MediaStream;
    const adapter = new JsSipAdapter({
      loadJsSip: () => Promise.resolve(fakeJsSip().jsSip),
      getUserMedia,
      makeSilence: () => ({ stream: silent, stop: stopped }),
    });
    await expect(adapter.requestMicrophone({ none: true })).resolves.toBe(silent);
    expect(getUserMedia).not.toHaveBeenCalled();
    adapter.close();
    expect(stopped).toHaveBeenCalledOnce();
  });
});

describe('readBridgeCopy', () => {
  it.each([
    ['{"copy":"forwarded","text":"BYE"}', { direction: 'forwarded', text: 'BYE' }],
    ['{"copy":"refused"}', { direction: 'refused', text: '' }],
    ['{"copy":"refused","status":486}', { direction: 'refused', text: '', status: 486 }],
  ] as const)('reads %s', (frame, traffic) => {
    expect(readBridgeCopy(frame)).toEqual(traffic);
  });

  it.each([
    'SIP/2.0 200 OK',
    '{not json',
    'null',
    '{"copy":"forwarded"}',
    '{"copy":"forwarded","text":3}',
    '{"copy":"refused","status":200}',
    '{"copy":"refused","status":"403"}',
    '{"copy":"other"}',
  ])('is not fooled by %s', (frame) => {
    expect(readBridgeCopy(frame)).toBeUndefined();
  });
});

describe('TrafficSocket', () => {
  it('reports each message sent and received, and passes everything through', () => {
    const { socket, sent } = innerSocket();
    const traffic: SipTraffic[] = [];
    const wrapped = new TrafficSocket(socket, (message) => traffic.push(message));
    const received = vi.fn();
    const connected = vi.fn();
    const disconnected = vi.fn();
    // JsSIP sets these after it is given the socket.
    wrapped.ondata = received;
    wrapped.onconnect = connected;
    wrapped.ondisconnect = disconnected;

    wrapped.connect();
    socket.onconnect();
    expect(wrapped.send('INVITE sip:ivr@phone.example.com SIP/2.0')).toBe(true);
    socket.ondata('SIP/2.0 100 Trying');
    socket.ondisconnect(false, 1000, 'bye');

    expect(socket.connect).toHaveBeenCalledOnce();
    expect(connected).toHaveBeenCalledOnce();
    expect(sent).toEqual(['INVITE sip:ivr@phone.example.com SIP/2.0']);
    expect(received).toHaveBeenCalledWith('SIP/2.0 100 Trying');
    expect(disconnected).toHaveBeenCalledWith(false, 1000, 'bye');
    expect(traffic).toEqual([
      { direction: 'sent', text: 'INVITE sip:ivr@phone.example.com SIP/2.0' },
      { direction: 'received', text: 'SIP/2.0 100 Trying' },
    ]);
    expect([wrapped.url, wrapped.sip_uri, wrapped.via_transport]).toEqual([
      socket.url,
      socket.sip_uri,
      'WSS',
    ]);
  });

  it('takes the bridge’s copies out of the SIP, when it asked for them', () => {
    const { socket } = innerSocket();
    const traffic: SipTraffic[] = [];
    const received = vi.fn();
    const wrapped = new TrafficSocket(socket, (message) => traffic.push(message), true);
    wrapped.ondata = received;
    socket.ondata('{"copy":"forwarded","text":"INVITE sip:ivr@x SIP/2.0"}');
    socket.ondata('{"copy":"refused","status":403}');
    socket.ondata('SIP/2.0 403 Forbidden');
    expect(received.mock.calls).toEqual([['SIP/2.0 403 Forbidden']]);
    expect(traffic).toEqual([
      { direction: 'forwarded', text: 'INVITE sip:ivr@x SIP/2.0' },
      { direction: 'refused', text: '', status: 403 },
      { direction: 'received', text: 'SIP/2.0 403 Forbidden' },
    ]);
  });

  it('leaves frames that look like copies to JsSIP when it asked for none', () => {
    const { socket } = innerSocket();
    const traffic: SipTraffic[] = [];
    const received = vi.fn();
    const wrapped = new TrafficSocket(socket, (message) => traffic.push(message));
    wrapped.ondata = received;
    socket.ondata('{"copy":"refused"}');
    expect(received).toHaveBeenCalledWith('{"copy":"refused"}');
    expect(traffic).toEqual([{ direction: 'received', text: '{"copy":"refused"}' }]);
  });

  it('reports nothing that could not be sent', () => {
    const { socket } = innerSocket();
    socket.send = () => false;
    const report = vi.fn();
    expect(new TrafficSocket(socket, report).send('BYE')).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it('carries the adapter’s call, whose messages reach its traffic subscribers', async () => {
    const { adapter, jssip } = setUp();
    const traffic: SipTraffic[] = [];
    adapter.subscribeTraffic((message) => traffic.push(message));
    adapter.start(session);
    await settle();
    const [wrapped] = jssip.made[0]?.config.sockets as TrafficSocket[];
    expect(wrapped).toBeInstanceOf(TrafficSocket);
    // The WebSocket underneath gets a message.
    jssip.socketObjects[0]?.ondata?.('SIP/2.0 180 Ringing');
    expect(traffic).toEqual([{ direction: 'received', text: 'SIP/2.0 180 Ringing' }]);
    adapter.close();
  });
});

describe('a call to an app that calls back (ADR 0044)', () => {
  const callsBack: PhoneSession = {
    ...session,
    target: 'sip:callback@phone.example.com',
    callsBack: true,
    callbackDelaySeconds: 15,
  };

  /** Places the call, has it answered, and has the app hang up. */
  async function waiting() {
    const setup = await placed(callsBack);
    setup.call.session.fire('confirmed');
    setup.call.session.fire('ended', 'remote');
    const ua = setup.jssip.made[0]?.ua;
    if (ua === undefined) throw new Error('no UA');
    /** Has the app's callback come in, as JsSIP reports it. */
    const ring = () => {
      const incoming = new FakeSession();
      ua.on_.newRTCSession?.({ originator: 'remote', session: incoming });
      return incoming;
    };
    return { ...setup, ua, ring };
  }

  it('tells the app the delay, and only an app that calls back', async () => {
    const app = await placed(callsBack);
    expect(app.call.options.extraHeaders).toEqual(['X-Callback-Delay: 15']);
    const ivr = await placed({ ...session, callbackDelaySeconds: 15 });
    expect(ivr.call.options.extraHeaders).toBeUndefined();
  });

  it('waits on the same connection once the app hangs up, without the microphone', async () => {
    const { events, mic, ua } = await waiting();
    expect(events.at(-1)).toEqual({ type: 'awaiting-callback', seconds: 15 });
    expect(mic.track.stopped).toBe(true);
    expect(ua.stopped).toBe(false);
  });

  it('rings for the callback, then answers it through the relay', async () => {
    const { adapter, events, ring } = await waiting();
    const incoming = ring();
    expect(events.at(-1)).toEqual({ type: 'incoming' });
    await adapter.requestMicrophone();
    adapter.answer();
    expect(incoming.answeredWith).toEqual([
      expect.objectContaining({
        pcConfig: { iceServers: session.iceServers, iceTransportPolicy: 'relay' },
      }),
    ]);
    incoming.fire('confirmed');
    expect(events.at(-1)).toMatchObject({ type: 'answered' });
    incoming.fire('ended', 'remote');
    expect(events.at(-1)).toEqual({ type: 'ended', by: 'them' });
  });

  it('turns the callback down as busy', async () => {
    const { adapter, events, ring } = await waiting();
    const incoming = ring();
    adapter.hangUp();
    expect(incoming.terminatedWith).toEqual([{ status_code: 486 }]);
    incoming.fire('failed', 'local', C.causes.REJECTED);
    expect(events.at(-1)).toEqual({ type: 'ended', by: 'you' });
  });

  it('ends quietly when the app gives up ringing, or the connection closes first', async () => {
    const rang = await waiting();
    rang.ring().fire('failed', 'remote', C.causes.CANCELED);
    expect(rang.events.at(-1)).toEqual({ type: 'ended', by: 'them' });
    const closed = await waiting();
    closed.ua.on_.disconnected?.();
    expect(closed.events.at(-1)).toEqual({ type: 'ended', by: 'them' });
  });

  it('says so when the connection drops, or the audio fails, on the callback', async () => {
    const dropped = await waiting();
    dropped.ring().fire('failed', 'local', C.causes.REJECTED);
    expect(dropped.events.at(-1)).toEqual({ type: 'failed', problem: 'connection' });
    const silent = await waiting();
    const incoming = silent.ring();
    incoming.fire('confirmed');
    incoming.fire('ended', 'local', C.causes.RTP_TIMEOUT);
    expect(silent.events.at(-1)).toEqual({ type: 'failed', problem: 'audio' });
  });

  it('turns away a call that comes in while it is not waiting for one', async () => {
    const { jssip } = await placed(callsBack);
    const stray = new FakeSession();
    jssip.made[0]?.ua.on_.newRTCSession?.({ originator: 'remote', session: stray });
    expect(stray.terminatedWith).toEqual([{ status_code: 486 }]);
  });
});
