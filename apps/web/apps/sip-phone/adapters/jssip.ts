/**
 * The SIP adapter on JsSIP (ADR 0024). It asks for the microphone itself, so it can tell a
 * refused microphone from a missing one, then places one call over its own WebSocket and
 * reports what happens as {@link SipAdapterEvent}s.
 *
 * JsSIP is loaded only when a call starts, so pages that never call don't download it.
 *
 * @packageDocumentation
 */

import type * as JsSip from 'jssip';
import type { RTCSession } from 'jssip/lib/RTCSession';
import type { Socket } from 'jssip/lib/Socket';
import type { UA } from 'jssip/lib/UA';
import type { CallProblem } from '@/apps/sip-phone/core/call-state';
import {
  PhoneError,
  type MicrophoneChoice,
  type PhoneSession,
  type SipAdapter,
  type SipAdapterEvent,
  type SipTraffic,
} from '@/apps/sip-phone/core/sip-adapter';

/** The parts of JsSIP the adapter uses; tests pass a fake. */
export type JsSipModule = Pick<typeof JsSip, 'UA' | 'WebSocketInterface' | 'C'>;

/** How the adapter gets JsSIP and the microphone; tests replace both. */
export interface JsSipAdapterOptions {
  /** Loads JsSIP. Defaults to a dynamic import. */
  readonly loadJsSip?: () => Promise<JsSipModule>;
  /** Asks for the microphone. Defaults to `navigator.mediaDevices.getUserMedia`. */
  readonly getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  /** Makes the silent stream for a call without a microphone. Defaults to {@link silence}. */
  readonly makeSilence?: () => SilentStream;
  /** How long an answered call may wait for its audio to connect, in milliseconds. */
  readonly audioTimeoutMs?: number;
  /** How long a call may wait for its first relay address before the INVITE, in milliseconds. */
  readonly relayTimeoutMs?: number;
}

/** How long a call waits for the relay to hand it an address by default. */
export const defaultRelayTimeoutMs = 8_000;

/** How long an answered call waits for its audio path by default: ICE through the relay. */
export const defaultAudioTimeoutMs = 10_000;

/** Sent as the From user; the bridge identifies the caller by its call token, not by this. */
const fromUser = 'visitor';

/**
 * How long past the delay the phone waits for an app's callback (ADR 0044) by itself. The
 * server closes the connection sooner when the callback is late; this only covers one that
 * never does.
 */
const callbackSpareSeconds = 60;

/** What JsSIP says of a call's end: which side ended it, and one of `JsSIP.C.causes`. */
interface CallEnd {
  readonly originator: string;
  readonly cause: string;
}

/** A stream of silence, and a way to let go of what makes it. */
export interface SilentStream {
  /** One audio track of silence. */
  readonly stream: MediaStream;
  /** Stops the track and what makes it. */
  readonly stop: () => void;
}

/**
 * Makes one audio track of silence with the Web Audio API: a stream destination with nothing
 * playing into it. A call without a microphone sends it, so it still has an audio sender for
 * the dial pad's RFC 4733 keys.
 */
export function silence(): SilentStream {
  const context = new AudioContext();
  const { stream } = context.createMediaStreamDestination();
  return {
    stream,
    stop: () => {
      for (const track of stream.getTracks()) track.stop();
      void context.close();
    },
  };
}

/** Maps a `getUserMedia` failure to a problem the visitor can act on. */
export function microphoneProblem(error: unknown): CallProblem {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'microphone-blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-microphone';
  return 'failed';
}

/**
 * Maps the cause of a JsSIP `failed` or `ended` event to a problem.
 *
 * @param cause - The event's cause, one of `JsSIP.C.causes`.
 * @param causes - `JsSIP.C.causes`.
 * @returns The problem to show.
 */
export function causeProblem(cause: string, causes: JsSipModule['C']['causes']): CallProblem {
  switch (cause) {
    case causes.USER_DENIED_MEDIA_ACCESS:
      return 'microphone-blocked';
    case causes.CONNECTION_ERROR:
    case causes.REQUEST_TIMEOUT:
      return 'connection';
    case causes.RTP_TIMEOUT:
      return 'audio';
    case causes.BUSY:
    case causes.UNAVAILABLE:
      return 'busy';
    default:
      return 'failed';
  }
}

/**
 * Reads one of the bridge's copy frames (ADR 0042): `{"copy":"forwarded","text":…}` or
 * `{"copy":"refused","status":403}`. Anything else, including any SIP, is not one.
 *
 * @param frame - A text frame from the WebSocket.
 * @returns The copy as traffic, or undefined.
 */
export function readBridgeCopy(frame: string): SipTraffic | undefined {
  // SIP starts with a method or `SIP/2.0`; only a copy starts with a brace.
  if (!frame.startsWith('{')) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(frame);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  const { copy, text, status } = value as Record<string, unknown>;
  if (copy === 'forwarded' && typeof text === 'string') return { direction: 'forwarded', text };
  if (copy !== 'refused') return undefined;
  if (status === undefined) return { direction: 'refused', text: '' };
  return Number.isInteger(status) && Number(status) >= 300 && Number(status) <= 699
    ? { direction: 'refused', text: '', status: Number(status) }
    : undefined;
}

/**
 * The browser bug that keeps a relay on a loopback address out of ICE: Firefox 143 and later
 * skip STUN and TURN servers on 127.0.0.1 or ::1 unless `media.peerconnection.ice.loopback` is on.
 */
export const loopbackRelayBug = 'https://bugzilla.mozilla.org/show_bug.cgi?id=1973521';

/**
 * Whether any of the relay's addresses is on the machine itself, such as a local test stack's
 * `turn:127.0.0.1:3478`.
 *
 * @param iceServers - The call's ICE servers.
 * @returns True when one of their URLs names a loopback host.
 */
export function hasLoopbackRelay(iceServers: readonly RTCIceServer[]): boolean {
  return iceServers
    .flatMap(({ urls }) => (typeof urls === 'string' ? [urls] : urls))
    .some((url) => {
      // turn:host[:port][?transport=...], with IPv6 hosts in brackets.
      const host = /^turns?:(\[[^\]]+\]|[^:?]+)/i.exec(url)?.[1]?.toLowerCase() ?? '';
      return /^127\./.test(host) || host === '[::1]' || host === 'localhost';
    });
}

/**
 * Writes the hash name of each DTLS fingerprint in an SDP in lower case, as browsers write it.
 *
 * @param sdp - A session description.
 * @returns The same description, with `a=fingerprint:SHA-256` read as `a=fingerprint:sha-256`.
 */
export function lowerFingerprintHash(sdp: string): string {
  return sdp.replace(
    /^(a=fingerprint:)(\S+)/gim,
    (_, name: string, hash: string) => name + hash.toLowerCase(),
  );
}

/**
 * A JsSIP socket that reports every message it sends or receives, around JsSIP's own
 * `WebSocketInterface`. JsSIP sets `ondata` and the other callbacks on the socket it is given
 * after it is made, so a subclass can't catch them; this passes each one through instead.
 */
export class TrafficSocket implements Socket {
  /** Set by JsSIP: called once the WebSocket is open. */
  onconnect: () => void = () => undefined;
  /** Set by JsSIP: called when the WebSocket closes or fails. */
  ondisconnect: (error: boolean, code?: number, reason?: string) => void = () => undefined;
  /** Set by JsSIP: called with each message received. */
  ondata: (data: string | ArrayBuffer) => void = () => undefined;

  /**
   * @param inner - JsSIP's WebSocket socket, which does the work.
   * @param report - Called with each message, before JsSIP sees it or after it is sent.
   * @param copies - True when the bridge sends its copy of its own leg (ADR 0042): those
   * frames are reported, and JsSIP never sees them.
   */
  constructor(
    private readonly inner: Socket,
    private readonly report: (traffic: SipTraffic) => void,
    copies = false,
  ) {
    inner.onconnect = () => this.onconnect();
    inner.ondisconnect = (error, code, reason) => this.ondisconnect(error, code, reason);
    inner.ondata = (data) => {
      if (typeof data === 'string') {
        const copy = copies ? readBridgeCopy(data) : undefined;
        if (copy !== undefined) return this.report(copy);
        this.report({ direction: 'received', text: data });
      }
      this.ondata(data);
    };
  }

  /** The WebSocket's URL. */
  get url(): string {
    return this.inner.url;
  }

  /** The socket's SIP URI. */
  get sip_uri(): string {
    return this.inner.sip_uri;
  }

  /** The transport named in Via headers, such as `WSS`. */
  get via_transport(): string {
    return this.inner.via_transport;
  }

  set via_transport(value: string) {
    this.inner.via_transport = value;
  }

  /** Opens the WebSocket. */
  connect(): void {
    this.inner.connect();
  }

  /** Closes the WebSocket. */
  disconnect(): void {
    this.inner.disconnect();
  }

  /** Sends one message and reports it. */
  send(message: string | BufferSource | Blob): boolean {
    const sent = this.inner.send(message);
    if (sent && typeof message === 'string') this.report({ direction: 'sent', text: message });
    return sent;
  }

  /** Whether the WebSocket is open. */
  isConnected(): boolean {
    return this.inner.isConnected();
  }

  /** Whether the WebSocket is opening. */
  isConnecting(): boolean {
    return this.inner.isConnecting();
  }
}

/** One call on JsSIP. Make a new adapter for each call. */
export class JsSipAdapter implements SipAdapter {
  private readonly listeners = new Set<(event: SipAdapterEvent) => void>();
  private readonly trafficListeners = new Set<(traffic: SipTraffic) => void>();
  private readonly loadJsSip: () => Promise<JsSipModule>;
  private readonly getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  private readonly makeSilence: () => SilentStream;
  private silent: SilentStream | undefined;
  private readonly audioTimeoutMs: number;
  private readonly relayTimeoutMs: number;
  private relayTimer: ReturnType<typeof setTimeout> | undefined;
  private audioTimer: ReturnType<typeof setTimeout> | undefined;
  private jssip: JsSipModule | undefined;
  private ua: UA | undefined;
  private session: RTCSession | undefined;
  private microphone: MediaStream | undefined;
  /** True once the call is over, or closed: nothing is reported after that. */
  private finished = false;
  /** True once the visitor hung up, so a cancel counts as their own hang-up. */
  private hungUp = false;
  /** True once the call's audio path (ICE) failed, whatever cause JsSIP then ends it with. */
  private audioFailed = false;
  /** The session the call was placed with. */
  private placed: PhoneSession | undefined;
  /** True from the moment an app that calls back hangs up until its callback rings. */
  private waiting = false;
  /** True while the callback rings, until it is answered or ends. */
  private ringing = false;
  private callbackTimer: ReturnType<typeof setTimeout> | undefined;

  /** @param options - Replacements for JsSIP and the microphone, for tests. */
  constructor(options: JsSipAdapterOptions = {}) {
    this.loadJsSip = options.loadJsSip ?? (() => import('jssip'));
    this.getUserMedia =
      options.getUserMedia ?? ((constraints) => navigator.mediaDevices.getUserMedia(constraints));
    this.makeSilence = options.makeSilence ?? silence;
    this.audioTimeoutMs = options.audioTimeoutMs ?? defaultAudioTimeoutMs;
    this.relayTimeoutMs = options.relayTimeoutMs ?? defaultRelayTimeoutMs;
  }

  /**
   * Asks the browser for the chosen microphone, or the default one; rejects with a PhoneError
   * when it isn't granted. With `none`, it asks nothing and resolves with silence.
   */
  async requestMicrophone(choice: MicrophoneChoice = {}): Promise<MediaStream> {
    if (this.microphone !== undefined) return this.microphone;
    if (choice.none === true) {
      this.silent = this.makeSilence();
      this.microphone = this.silent.stream;
      return this.microphone;
    }
    const audio = choice.deviceId === undefined ? true : { deviceId: { exact: choice.deviceId } };
    let stream: MediaStream;
    try {
      stream = await this.getUserMedia({ audio, video: false });
    } catch (error) {
      throw new PhoneError(microphoneProblem(error));
    }
    if (this.finished) {
      // Closed while the browser asked: let go of the microphone at once.
      for (const track of stream.getTracks()) track.stop();
      return stream;
    }
    this.microphone = stream;
    return stream;
  }

  /** Subscribes to the call's events; returns a function that unsubscribes. */
  subscribe(listener: (event: SipAdapterEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Subscribes to the call's SIP messages; returns a function that unsubscribes. */
  subscribeTraffic(listener: (traffic: SipTraffic) => void): () => void {
    this.trafficListeners.add(listener);
    return () => this.trafficListeners.delete(listener);
  }

  /** Connects with the session and places its call. */
  start(session: PhoneSession): void {
    void this.place(session);
  }

  /** Sends one DTMF digit on the call. */
  sendDtmf(digit: string): void {
    const { jssip, session } = this;
    if (!/^[0-9A-D*#]$/.test(digit) || jssip === undefined || session?.isEstablished() !== true) {
      return;
    }
    // RFC 4733 events in the RTP stream, which the IVR's endpoint expects.
    session.sendDTMF(digit, { transportType: jssip.C.DTMF_TRANSPORT.RFC2833, duration: 160 });
  }

  /** Mutes or unmutes the microphone on the call. */
  setMuted(muted: boolean): void {
    if (this.session === undefined) return;
    if (muted) this.session.mute({ audio: true });
    else this.session.unmute({ audio: true });
  }

  /** Ends the call, or stops it being placed; turns down a ringing callback. */
  hangUp(): void {
    if (this.finished) return;
    this.hungUp = true;
    if (this.session !== undefined && !this.session.isEnded()) {
      this.session.terminate(this.ringing ? { status_code: 486 } : undefined);
      return;
    }
    // Not placed yet: there is nothing to send, so the call is over now.
    this.finish({ type: 'ended', by: 'you' });
  }

  /** Answers the ringing callback with the microphone asked for last. */
  answer(): void {
    const call = this.session;
    const placed = this.placed;
    if (!this.ringing || call === undefined || placed === undefined) return;
    if (this.microphone === undefined) return;
    this.ringing = false;
    call.answer({
      mediaStream: this.microphone,
      pcConfig: {
        iceServers: [...placed.iceServers],
        iceTransportPolicy: placed.relayOnly ? 'relay' : 'all',
      },
    });
  }

  /** Drops the connection and releases the microphone, without more events. */
  close(): void {
    this.finished = true;
    this.listeners.clear();
    this.trafficListeners.clear();
    this.release();
  }

  private async place(session: PhoneSession): Promise<void> {
    let jssip: JsSipModule;
    try {
      await this.requestMicrophone();
    } catch (error) {
      const problem = error instanceof PhoneError ? error.problem : 'failed';
      return this.finish({ type: 'failed', problem });
    }
    try {
      jssip = await this.loadJsSip();
    } catch {
      return this.finish({ type: 'failed', problem: 'unavailable' });
    }
    if (this.finished) return this.release();
    if (this.hungUp) return this.finish({ type: 'ended', by: 'you' });
    this.jssip = jssip;
    this.placed = session;

    const host = URL.parse(session.webSocketUrl)?.hostname;
    if (host === undefined) return this.finish({ type: 'failed', problem: 'bad-address' });
    const ua = new jssip.UA({
      sockets: [
        new TrafficSocket(
          new jssip.WebSocketInterface(session.webSocketUrl),
          (traffic) => {
            for (const listener of this.trafficListeners) listener(traffic);
          },
          session.bridgeCopies === true,
        ),
      ],
      uri: `sip:${fromUser}@${host}`,
      register: false,
      // The bridge carries one INVITE per call, so no session refreshes.
      session_timers: false,
      user_agent: 'rcalvert.dev phone',
    });
    this.ua = ua;
    let opened = false;
    ua.on('connected', () => {
      opened = true;
      this.call(jssip, ua, session);
    });
    // A far end whose own server never opens the WebSocket takes no calls from browsers.
    ua.on('disconnected', () => {
      // The server closes the connection once a callback is late; nothing went wrong.
      if (this.waiting) return this.finish({ type: 'ended', by: 'them' });
      this.finish({
        type: 'failed',
        problem: session.direct === true && !opened ? 'no-webrtc' : 'connection',
      });
    });
    ua.on('newRTCSession', ({ originator, session: call }) => {
      if (originator === 'remote') this.ring(jssip, call);
    });
    // Asterisk's summaries of the IVR's own calls to apps arrive as MESSAGE requests (ADR 0043).
    // The traffic log keeps them for the Flow tab; listening lets JsSIP answer each with a 200,
    // where it would otherwise answer 405.
    ua.on('newMessage', () => undefined);
    ua.start();
  }

  private call(jssip: JsSipModule, ua: UA, session: PhoneSession): void {
    if (this.finished || this.session !== undefined || this.microphone === undefined) return;
    // JsSIP sends the INVITE once ICE gathering ends. When the relay can't be reached, gathering
    // only ends after the browser gives up on it, long after the visitor has, so the call goes as
    // soon as it has an address to offer, and ends with a clear problem if none comes in time.
    let sendOffer: (() => void) | undefined;
    let offered = false;
    const noRelay = () => {
      if (!hasLoopbackRelay(session.iceServers)) return this.failWith('relay');
      console.warn(
        `The relay is on a loopback address, which some browsers leave out of calls: ${loopbackRelayBug}`,
      );
      this.failWith('loopback-relay');
    };
    this.relayTimer = setTimeout(() => {
      if (this.finished || offered) return;
      if (!session.relayOnly && sendOffer !== undefined) return sendOffer();
      noRelay();
    }, this.relayTimeoutMs);
    const delay = session.callbackDelaySeconds;
    const call = ua.call(session.target, {
      // ADR 0044: an app that calls back learns when to from the call itself.
      ...(session.callsBack === true && delay !== undefined
        ? { extraHeaders: [`X-Callback-Delay: ${Math.round(delay)}`] }
        : {}),
      mediaStream: this.microphone,
      pcConfig: {
        iceServers: [...session.iceServers],
        iceTransportPolicy: session.relayOnly ? 'relay' : 'all',
      },
      eventHandlers: {
        progress: () => this.emit({ type: 'progress' }),
        peerconnection: ({ peerconnection }) => {
          this.watchAudio(peerconnection);
          // A browser that skips the relay ends gathering at once with no relay address, and
          // JsSIP would then send an offer with none, which the far end can only refuse.
          peerconnection.addEventListener('icegatheringstatechange', () => {
            if (peerconnection.iceGatheringState !== 'complete') return;
            if (session.relayOnly && !offered && !this.finished) noRelay();
          });
        },
        // Asterisk names the fingerprint's hash "SHA-256". SDP's grammar ignores case there,
        // but Firefox 162.0.1 and later refuse the answer unless it reads "sha-256".
        sdp: (event) => {
          if (event.originator === 'remote') event.sdp = lowerFingerprintHash(event.sdp);
        },
        // JsSIP then fails the call with only "Bad Media Description", so keep the browser's
        // own reason for whoever looks at the console, such as a test that failed.
        'peerconnection:setremotedescriptionfailed': (error) => {
          console.warn(`The browser refused the answer: ${String(error)}`);
        },
        icecandidate: ({ candidate, ready }) => {
          sendOffer = () => {
            offered = true;
            this.clearRelayTimer();
            ready();
          };
          if (!session.relayOnly || candidate.type === 'relay') sendOffer();
        },
        confirmed: () => {
          const stream = new MediaStream();
          for (const receiver of call.connection?.getReceivers() ?? []) {
            stream.addTrack(receiver.track);
          }
          this.emit({ type: 'answered', remoteStream: stream });
        },
        ended: (event) => {
          // An app that calls back hangs up first; then the connection waits for it.
          if (event.originator !== 'local' && session.callsBack === true && !this.hungUp) {
            return this.awaitCallback(session.callbackDelaySeconds ?? 0);
          }
          this.finishFrom(event, jssip.C.causes);
        },
        failed: (event) => this.failFrom(event, jssip.C.causes),
      },
    });
    this.session = call;
    this.emit({ type: 'connected' });
  }

  /** Lets go of the call's audio and waits on the same connection for the app's callback. */
  private awaitCallback(seconds: number): void {
    this.session = undefined;
    this.waiting = true;
    this.clearAudioTimer();
    this.clearRelayTimer();
    this.releaseMicrophone();
    this.callbackTimer = setTimeout(
      () => this.finish({ type: 'ended', by: 'them' }),
      (seconds + callbackSpareSeconds) * 1000,
    );
    this.emit({ type: 'awaiting-callback', seconds });
  }

  /** Takes the app's callback, or turns away any other call that comes in. */
  private ring(jssip: JsSipModule, call: RTCSession): void {
    if (!this.waiting || this.finished) {
      call.terminate({ status_code: 486 });
      return;
    }
    this.waiting = false;
    this.ringing = true;
    this.audioFailed = false;
    if (this.callbackTimer !== undefined) clearTimeout(this.callbackTimer);
    this.callbackTimer = undefined;
    this.session = call;
    const relayOnly = this.placed?.relayOnly === true;
    call.on('peerconnection', ({ peerconnection }) => this.watchAudio(peerconnection));
    call.on('sdp', (event) => {
      if (event.originator === 'remote') event.sdp = lowerFingerprintHash(event.sdp);
    });
    // As for a call the phone places: the answer goes once it has an address through the relay.
    call.on('icecandidate', ({ candidate, ready }) => {
      if (!relayOnly || candidate.type === 'relay') ready();
    });
    call.on('confirmed', () => {
      const stream = new MediaStream();
      for (const receiver of call.connection?.getReceivers() ?? []) stream.addTrack(receiver.track);
      this.emit({ type: 'answered', remoteStream: stream });
    });
    call.on('ended', (event) => this.finishFrom(event, jssip.C.causes));
    call.on('failed', (event) => {
      // The app gave up on its callback before an answer.
      if (event.originator === 'remote' && event.cause === jssip.C.causes.CANCELED) {
        return this.finish({ type: 'ended', by: 'them' });
      }
      this.failFrom(event, jssip.C.causes);
    });
    this.emit({ type: 'incoming' });
  }

  /** Reports the end of an answered call: a hang-up by either side, or what cut it off. */
  private finishFrom(event: CallEnd, causes: JsSipModule['C']['causes']): void {
    if (this.hungUp) return this.finish({ type: 'ended', by: 'you' });
    // JsSIP hangs up by itself when the audio or the connection fails, and calls that local too.
    if (event.originator !== 'remote') return this.failFrom(event, causes);
    this.finish({ type: 'ended', by: 'them' });
  }

  /** Reports a call that JsSIP says failed, unless the visitor hung up. */
  private failFrom({ originator, cause }: CallEnd, causes: JsSipModule['C']['causes']): void {
    if (this.hungUp) return this.finish({ type: 'ended', by: 'you' });
    if (this.audioFailed) return this.finish({ type: 'failed', problem: 'audio' });
    // Before an answer JsSIP drops its own reason for giving up and says only that it canceled or
    // rejected the call. Without a hang-up or an audio failure, it lost the connection.
    const gaveUp =
      originator === 'local' && (cause === causes.CANCELED || cause === causes.REJECTED);
    const problem = gaveUp ? 'connection' : causeProblem(cause, causes);
    // The plain "failed" problem says nothing more, so leave JsSIP's cause for whoever looks at
    // the console, such as a test that failed.
    if (problem === 'failed') console.warn(`The call failed: ${cause}`);
    this.finish({ type: 'failed', problem });
  }

  /**
   * Ends the call if its audio path fails, or hasn't connected some time after the answer, so
   * the visitor isn't left in a silent call where the keys do nothing.
   */
  private watchAudio(connection: RTCPeerConnection): void {
    const fail = () => this.failWith('audio');
    // JsSIP listens first and ends the call itself, with a Reason header that says why. A capture
    // listener runs before it, so that end is known to be the audio's.
    connection.addEventListener(
      'iceconnectionstatechange',
      () => {
        if (connection.iceConnectionState === 'failed') this.audioFailed = true;
      },
      { capture: true },
    );
    connection.addEventListener('iceconnectionstatechange', () => {
      const state = connection.iceConnectionState;
      if (state === 'failed') fail();
      if (state === 'connected' || state === 'completed') this.clearAudioTimer();
    });
    connection.addEventListener('signalingstatechange', () => {
      const state = connection.iceConnectionState;
      if (connection.signalingState !== 'stable' || this.audioTimer !== undefined) return;
      if (state === 'connected' || state === 'completed') return;
      this.audioTimer = setTimeout(fail, this.audioTimeoutMs);
    });
  }

  /**
   * Ends the call for a problem the adapter found itself. The problem is reported first: JsSIP
   * reports the call's end inside `terminate()`, which would otherwise win as "ended by you".
   */
  private failWith(problem: CallProblem): void {
    if (this.finished) return;
    const call = this.session;
    this.finish({ type: 'failed', problem });
    if (call !== undefined && !call.isEnded()) call.terminate();
  }

  private clearRelayTimer(): void {
    if (this.relayTimer !== undefined) clearTimeout(this.relayTimer);
    this.relayTimer = undefined;
  }

  private clearAudioTimer(): void {
    if (this.audioTimer !== undefined) clearTimeout(this.audioTimer);
    this.audioTimer = undefined;
  }

  private emit(event: SipAdapterEvent): void {
    if (this.finished) return;
    for (const listener of this.listeners) listener(event);
  }

  /** Stops the microphone, or the silence sent in its place. */
  private releaseMicrophone(): void {
    for (const track of this.microphone?.getTracks() ?? []) track.stop();
    this.microphone = undefined;
    this.silent?.stop();
    this.silent = undefined;
  }

  /** Reports the last event, then lets go of everything. */
  private finish(event: SipAdapterEvent): void {
    if (this.finished) return;
    this.emit(event);
    this.finished = true;
    this.release();
  }

  private release(): void {
    this.clearAudioTimer();
    this.clearRelayTimer();
    if (this.callbackTimer !== undefined) clearTimeout(this.callbackTimer);
    this.callbackTimer = undefined;
    this.waiting = false;
    this.ringing = false;
    this.releaseMicrophone();
    const ua = this.ua;
    this.ua = undefined;
    if (ua !== undefined) {
      ua.removeAllListeners();
      ua.stop();
    }
  }
}
