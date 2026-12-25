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
  type CallProblem,
  type CallState,
} from '@/apps/sip-phone/core/call-state';
import {
  logMessage,
  maxLogMessages,
  type CallRecord,
  type CallResult,
  type LoggedMessage,
} from '@/apps/sip-phone/core/call-history';
import {
  PhoneError,
  type MicrophoneChoice,
  type SipAdapter,
  type WebPhoneConfig,
} from '@/apps/sip-phone/core/sip-adapter';

/** The call before this one: where it went and, if it was answered, how long it lasted. */
export interface LastCall {
  /** The address called, as passed to `call`. */
  readonly target: string;
  /** Whole seconds from the answer to the end; left out when it was never answered. */
  readonly seconds?: number;
}

/** What {@link useWebPhone} gives the phone's UI. */
export interface WebPhone {
  /** Where the call is. */
  readonly state: CallState;
  /**
   * The visitor's microphone, from the moment it is granted until the call ends. A call placed
   * without one (`none`) leaves it undefined.
   */
  readonly microphone: MediaStream | undefined;
  /** The far end's audio once answered, for an `<audio>` element's `srcObject`. */
  readonly remoteStream: MediaStream | undefined;
  /** The keys sent during the current call, in order; cleared when the next call starts. */
  readonly sentDigits: string;
  /** The last call that finished, kept until the next one starts. */
  readonly lastCall: LastCall | undefined;
  /**
   * Calls `target`, such as `sip:ivr@example.com`, with the microphone `choice` names. Does
   * nothing unless the phone is idle.
   */
  readonly call: (target: string, choice?: MicrophoneChoice) => void;
  /** Hangs up, or stops a call that is still connecting. */
  readonly hangUp: () => void;
  /**
   * Whether the microphone is muted: during a call, the call's own state; before one, whether
   * the next call starts muted. It carries on from one call to the next.
   */
  readonly muted: boolean;
  /** Mutes or unmutes the microphone, during a call or for the next one. */
  readonly toggleMute: () => void;
  /** Sends one DTMF digit during a call. */
  readonly sendDigit: (digit: string) => void;
}

/** Options of {@link useWebPhone}. */
export interface WebPhoneOptions {
  /** Called once with each call that finishes, with its cleaned SIP log, for a call history. */
  readonly onCallEnd?: (call: CallRecord) => void;
}

/** The failure action for an error from the microphone or the session source. */
function failure(error: unknown): Extract<CallAction, { type: 'failed' }> {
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
 * @param options - What to do as calls finish.
 * @returns The phone's state and controls.
 */
export function useWebPhone(
  config: WebPhoneConfig,
  createAdapter: () => SipAdapter,
  options: WebPhoneOptions = {},
): WebPhone {
  const [state, dispatch] = useReducer(callReducer, initialCallState);
  const [microphone, setMicrophone] = useState<MediaStream | undefined>();
  const [remoteStream, setRemoteStream] = useState<MediaStream | undefined>();
  const [sentDigits, setSentDigits] = useState('');
  const [lastCall, setLastCall] = useState<LastCall | undefined>();
  const adapter = useRef<SipAdapter | undefined>(undefined);
  // The controls are stable callbacks, so they read the latest values through refs.
  const stateRef = useRef(state);
  const configRef = useRef(config);
  const createRef = useRef(createAdapter);
  const onCallEndRef = useRef(options.onCallEnd);
  const callCount = useRef(0);
  // Muted for the next call: set before a call, and kept from the last one.
  const [mutedNext, setMutedNext] = useState(false);
  const mutedNextRef = useRef(mutedNext);
  useEffect(() => {
    mutedNextRef.current = mutedNext;
    stateRef.current = state;
    configRef.current = config;
    createRef.current = createAdapter;
    onCallEndRef.current = options.onCallEnd;
  });

  // An unmounted phone drops its call and releases the microphone.
  useEffect(() => () => adapter.current?.close(), []);

  const call = useCallback((target: string, choice: MicrophoneChoice = {}) => {
    // The adapter check also stops a double click before the state reaches the ref.
    if (stateRef.current.status !== 'idle' || adapter.current !== undefined) return;
    dispatch({ type: 'start' });
    setRemoteStream(undefined);
    setSentDigits('');
    setLastCall(undefined);
    let answeredAt: number | undefined;
    const startedAt = Date.now();
    const log: LoggedMessage[] = [];
    // Set once the session says the call skips the bridge.
    let direct = false;
    callCount.current += 1;
    const id = `${startedAt}-${callCount.current}`;
    const finish = (problem?: CallProblem) => {
      const endedAt = Date.now();
      const seconds =
        answeredAt === undefined
          ? undefined
          : Math.max(0, Math.floor((endedAt - answeredAt) / 1000));
      setLastCall(seconds === undefined ? { target } : { target, seconds });
      const result: CallResult =
        problem !== undefined
          ? { kind: 'failed', problem }
          : seconds === undefined
            ? { kind: 'not-answered' }
            : { kind: 'answered', seconds };
      onCallEndRef.current?.({
        id,
        target,
        startedAt,
        endedAt,
        result,
        log: [...log],
        ...(direct ? { direct: true } : {}),
      });
    };
    const current = createRef.current();
    adapter.current = current;
    const isCurrent = () => adapter.current === current;
    current.subscribeTraffic?.((traffic) => {
      if (isCurrent() && log.length < maxLogMessages) {
        log.push(logMessage(traffic, Date.now() - startedAt));
      }
    });
    const giveUp = (error: unknown) => {
      if (!isCurrent()) return;
      adapter.current = undefined;
      current.close();
      setMicrophone(undefined);
      const action = failure(error);
      finish(action.problem);
      dispatch(action);
    };
    current.subscribe((event) => {
      if (event.type === 'answered') {
        answeredAt = Date.now();
        setRemoteStream(event.remoteStream);
        const muted = mutedNextRef.current;
        if (muted) current.setMuted(true);
        dispatch({ type: 'answered', at: answeredAt, muted });
        return;
      }
      if (event.type === 'ended' || event.type === 'failed') {
        adapter.current = undefined;
        setRemoteStream(undefined);
        setMicrophone(undefined);
        finish(event.type === 'failed' ? event.problem : undefined);
      }
      dispatch(event);
    });
    const silence = { none: true } as const;
    const asked = current.requestMicrophone(choice).then(
      (stream) => ({ stream, silent: choice.none === true }),
      (error: unknown) =>
        choice.orSilence === true && isCurrent()
          ? current.requestMicrophone(silence).then((stream) => ({ stream, silent: true }))
          : Promise.reject(error),
    );
    asked.then(({ stream, silent }) => {
      if (!isCurrent()) return;
      if (!silent) setMicrophone(stream);
      dispatch({ type: 'microphone-ready' });
      configRef.current.getSession(target).then((session) => {
        direct = session.direct === true;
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
    if (now.status !== 'in-call') {
      // Before an answer there is nothing to mute yet: the call starts as this says.
      setMutedNext((muted) => !muted);
      return;
    }
    adapter.current?.setMuted(!now.muted);
    setMutedNext(!now.muted);
    dispatch({ type: 'toggle-mute' });
  }, []);

  const sendDigit = useCallback((digit: string) => {
    if (stateRef.current.status !== 'in-call' || adapter.current === undefined) return;
    adapter.current.sendDtmf(digit);
    setSentDigits((digits) => digits + digit);
  }, []);

  return {
    state,
    muted: state.status === 'in-call' ? state.muted : mutedNext,
    microphone,
    remoteStream,
    sentDigits,
    lastCall,
    call,
    hangUp,
    toggleMute,
    sendDigit,
  };
}
