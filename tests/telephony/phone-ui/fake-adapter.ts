/**
 * A fake {@link SipAdapter} for tests: it records what the phone asked for, and the test says
 * what happens next by calling {@link FakeAdapter.emit}.
 *
 * @packageDocumentation
 */

import type { CallProblem } from '@/apps/sip-phone/core/call-state';
import {
  PhoneError,
  type MicrophoneChoice,
  type PhoneSession,
  type SipAdapter,
  type SipAdapterEvent,
  type SipTraffic,
} from '@/apps/sip-phone/core/sip-adapter';

/** A SIP adapter that does nothing until the test tells it what happened. */
export class FakeAdapter implements SipAdapter {
  /** The session `start` was given, once it was called. */
  started: PhoneSession | undefined;
  /** Every digit sent, in order. */
  readonly digits: string[] = [];
  /** Every mute change, in order. */
  readonly muted: boolean[] = [];
  /** How many times `hangUp` was called. */
  hangUps = 0;
  /** How many times `answer` was called. */
  answers = 0;
  /** True once `close` was called. */
  closed = false;
  /** How many times the phone asked for the microphone. */
  microphoneRequests = 0;
  /** The microphone each request asked for. */
  readonly microphoneChoices: MicrophoneChoice[] = [];
  /** The stream every granted microphone request resolves with. */
  readonly microphone = { getTracks: () => [] } as unknown as MediaStream;
  private readonly listeners = new Set<(event: SipAdapterEvent) => void>();
  private readonly trafficListeners = new Set<(traffic: SipTraffic) => void>();
  private answerMicrophone: ((problem: CallProblem | undefined) => void) | undefined;

  /**
   * @param autoGrant - Grant the microphone at once; false leaves the request waiting until the
   * test calls {@link FakeAdapter.grantMicrophone} or {@link FakeAdapter.denyMicrophone}.
   */
  constructor(private readonly autoGrant = true) {}

  /** Asks for the microphone: granted at once, or when the test says. */
  requestMicrophone(choice: MicrophoneChoice = {}): Promise<MediaStream> {
    this.microphoneRequests += 1;
    this.microphoneChoices.push(choice);
    if (this.autoGrant) return Promise.resolve(this.microphone);
    return new Promise((resolve, reject) => {
      this.answerMicrophone = (problem) =>
        problem === undefined ? resolve(this.microphone) : reject(new PhoneError(problem));
    });
  }

  /** Grants a waiting microphone request. */
  grantMicrophone(): void {
    this.answerMicrophone?.(undefined);
  }

  /**
   * Refuses a waiting microphone request.
   *
   * @param problem - Why.
   */
  denyMicrophone(problem: CallProblem = 'microphone-blocked'): void {
    this.answerMicrophone?.(problem);
  }

  /** Connects with the session and places its call. */
  start(session: PhoneSession): void {
    this.started = session;
  }

  /** Sends one DTMF digit on the call. */
  sendDtmf(digit: string): void {
    this.digits.push(digit);
  }

  /** Mutes or unmutes the microphone on the call. */
  setMuted(muted: boolean): void {
    this.muted.push(muted);
  }

  /** Ends the call, or stops it being placed. */
  hangUp(): void {
    this.hangUps += 1;
  }

  /** Answers the ringing callback. */
  answer(): void {
    this.answers += 1;
  }

  /** Drops the connection and releases the microphone, without more events. */
  close(): void {
    this.closed = true;
    this.listeners.clear();
    this.trafficListeners.clear();
  }

  /** Subscribes to the call's events; returns a function that unsubscribes. */
  subscribe(listener: (event: SipAdapterEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Reports an event to the phone, as a real adapter would.
   *
   * @param event - What happened.
   */
  emit(event: SipAdapterEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  /** Subscribes to the call's SIP messages; returns a function that unsubscribes. */
  subscribeTraffic(listener: (traffic: SipTraffic) => void): () => void {
    this.trafficListeners.add(listener);
    return () => this.trafficListeners.delete(listener);
  }

  /**
   * Reports a SIP message to the phone, as a real adapter would.
   *
   * @param traffic - The message and which way it went.
   */
  sip(traffic: SipTraffic): void {
    for (const listener of this.trafficListeners) listener(traffic);
  }
}
