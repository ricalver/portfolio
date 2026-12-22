'use client';

/**
 * `useWebPhone`: the phone's state machine wired to a SIP adapter, for React.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { callReducer, initialCallState, type CallState } from '../core/call-state';
import { PhoneError, type SipAdapter, type WebPhoneConfig } from '../core/sip-adapter';

/** What {@link useWebPhone} gives the phone's UI. */
export interface WebPhone {
  /** Where the call is. */
  readonly state: CallState;
  /** The far end's audio once answered, for an `<audio>` element's `srcObject`. */
  readonly remoteStream: MediaStream | undefined;
  /** Places a call. Does nothing unless the phone is idle. */
  readonly call: () => void;
  /** Hangs up, or stops a call that is still connecting. */
  readonly hangUp: () => void;
  /** Mutes or unmutes the microphone during a call. */
  readonly toggleMute: () => void;
  /** Sends one DTMF digit during a call. */
  readonly sendDigit: (digit: string) => void;
}

/**
 * Runs the phone. Each call gets a fresh adapter from `createAdapter` and a fresh session from
 * `config.getSession`. The call is dropped when the component unmounts.
 *
 * @param config - Where sessions come from.
 * @param createAdapter - Makes the adapter for one call, such as `() => new JsSipAdapter()`.
 * @returns The phone's state and controls.
 */
export function useWebPhone(config: WebPhoneConfig, createAdapter: () => SipAdapter): WebPhone {
  const [state, dispatch] = useReducer(callReducer, initialCallState);
  const [remoteStream, setRemoteStream] = useState<MediaStream | undefined>();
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

  const call = useCallback(() => {
    // The adapter check also stops a double click before the state reaches the ref.
    if (stateRef.current.status !== 'idle' || adapter.current !== undefined) return;
    dispatch({ type: 'start' });
    setRemoteStream(undefined);
    const current = createRef.current();
    adapter.current = current;
    current.subscribe((event) => {
      if (event.type === 'answered') {
        setRemoteStream(event.remoteStream);
        dispatch({ type: 'answered', at: Date.now() });
        return;
      }
      if (event.type === 'ended' || event.type === 'failed') {
        adapter.current = undefined;
        setRemoteStream(undefined);
      }
      dispatch(event);
    });
    configRef.current.getSession().then(
      (session) => {
        if (adapter.current === current) current.start(session);
      },
      (error: unknown) => {
        if (adapter.current !== current) return;
        adapter.current = undefined;
        current.close();
        if (error instanceof PhoneError) {
          dispatch(
            error.retryAfterSeconds === undefined
              ? { type: 'failed', problem: error.problem }
              : {
                  type: 'failed',
                  problem: error.problem,
                  retryAfterSeconds: error.retryAfterSeconds,
                },
          );
        } else {
          dispatch({ type: 'failed', problem: 'unavailable' });
        }
      },
    );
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
    if (stateRef.current.status === 'in-call') adapter.current?.sendDtmf(digit);
  }, []);

  return { state, remoteStream, call, hangUp, toggleMute, sendDigit };
}
