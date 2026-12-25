'use client';

/**
 * `useWebPhone`: the phone's state machine wired to a SIP adapter, for React.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  callReducer,
  initialCallState,
  type CallAction,
  type CallState,
} from '@/apps/sip-phone/core/call-state';
import {
  PhoneError,
  type SipAdapter,
  type WebPhoneConfig,
} from '@/apps/sip-phone/core/sip-adapter';

/** What {@link useWebPhone} gives the phone's UI. */
export interface WebPhone {
  /** Where the call is. */
  readonly state: CallState;
  /** The visitor's microphone, from the moment it is granted until the call ends. */
  readonly microphone: MediaStream | undefined;
  /** The far end's audio once answered, for an `<audio>` element's `srcObject`. */
  readonly remoteStream: MediaStream | undefined;
  /** The keys sent during the current call, in order; cleared when the next call starts. */
  readonly sentDigits: string;
  /** Calls `target`, such as `sip:ivr@example.com`. Does nothing unless the phone is idle. */
  readonly call: (target: string) => void;
  /** Hangs up, or stops a call that is still connecting. */
  readonly hangUp: () => void;
  /** Mutes or unmutes the microphone during a call. */
  readonly toggleMute: () => void;
  /** Sends one DTMF digit during a call. */
  readonly sendDigit: (digit: string) => void;
}

/** The failure action for an error from the microphone or the session source. */
function failure(error: unknown): CallAction {
  if (!(error instanceof PhoneError)) return { type: 'failed', problem: 'unavailable' };
  return error.retryAfterSeconds === undefined
    ? { type: 'failed', problem: error.problem }
    : { type: 'failed', problem: error.problem, retryAfterSeconds: error.retryAfterSeconds };
}

/**
 * Runs the phone. Each call gets a fresh adapter from `createAdapter`. It first waits for the
 * microphone, then gets a session from `config.getSession` and places the call, so no call
 * token is spent before the visitor has allowed the microphone. The call is dropped when the
 * component unmounts.
 *
 * @param config - Where sessions come from.
 * @param createAdapter - Makes the adapter for one call, such as `() => new JsSipAdapter()`.
 * @returns The phone's state and controls.
 */
export function useWebPhone(config: WebPhoneConfig, createAdapter: () => SipAdapter): WebPhone {
  const [state, dispatch] = useReducer(callReducer, initialCallState);
  const [microphone, setMicrophone] = useState<MediaStream | undefined>();
  const [remoteStream, setRemoteStream] = useState<MediaStream | undefined>();
  const [sentDigits, setSentDigits] = useState('');
  const adapter = useRef<SipAdapter | undefined>(undefined);
  // The controls are stable callbacks, so they read the latest values through refs.
  const stateRef = useRef(state);
  const configRef = useRef(config);
  const createRef = useRef(createAdapter);
  useEffect(() => {
    stateRef.current = state;
    configRef.current = config;
    createRef.current = createAdapter;
  });

  // An unmounted phone drops its call and releases the microphone.
  useEffect(() => () => adapter.current?.close(), []);

  const call = useCallback((target: string) => {
    // The adapter check also stops a double click before the state reaches the ref.
    if (stateRef.current.status !== 'idle' || adapter.current !== undefined) return;
    dispatch({ type: 'start' });
    setRemoteStream(undefined);
    setSentDigits('');
    const current = createRef.current();
    adapter.current = current;
    const isCurrent = () => adapter.current === current;
    const giveUp = (error: unknown) => {
      if (!isCurrent()) return;
      adapter.current = undefined;
      current.close();
      setMicrophone(undefined);
      dispatch(failure(error));
    };
    current.subscribe((event) => {
      if (event.type === 'answered') {
        setRemoteStream(event.remoteStream);
        dispatch({ type: 'answered', at: Date.now() });
        return;
      }
      if (event.type === 'ended' || event.type === 'failed') {
        adapter.current = undefined;
        setRemoteStream(undefined);
        setMicrophone(undefined);
      }
      dispatch(event);
    });
    current.requestMicrophone().then((stream) => {
      if (!isCurrent()) return;
      setMicrophone(stream);
      dispatch({ type: 'microphone-ready' });
      configRef.current.getSession(target).then((session) => {
        if (isCurrent()) current.start(session);
      }, giveUp);
    }, giveUp);
  }, []);

  const hangUp = useCallback(() => {
    const current = adapter.current;
    if (current === undefined) return;
    dispatch({ type: 'hang-up' });
    current.hangUp();
  }, []);

  const toggleMute = useCallback(() => {
    const now = stateRef.current;
    if (now.status !== 'in-call') return;
    adapter.current?.setMuted(!now.muted);
    dispatch({ type: 'toggle-mute' });
  }, []);

  const sendDigit = useCallback((digit: string) => {
    if (stateRef.current.status !== 'in-call' || adapter.current === undefined) return;
    adapter.current.sendDtmf(digit);
    setSentDigits((digits) => digits + digit);
  }, []);

  return { state, microphone, remoteStream, sentDigits, call, hangUp, toggleMute, sendDigit };
}
