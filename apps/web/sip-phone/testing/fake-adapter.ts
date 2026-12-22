/**
 * A fake {@link SipAdapter} for tests: it records what the phone asked for, and the test says
 * what happens next by calling {@link FakeAdapter.emit}.
 *
 * @packageDocumentation
 */

import type { PhoneSession, SipAdapter, SipAdapterEvent } from '../core/sip-adapter';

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
  /** True once `close` was called. */
  closed = false;
  private readonly listeners = new Set<(event: SipAdapterEvent) => void>();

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

  /** Drops the connection and releases the microphone, without more events. */
  close(): void {
    this.closed = true;
    this.listeners.clear();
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
}
