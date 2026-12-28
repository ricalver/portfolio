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
import type { AddressNames } from '@/apps/sip-phone/core/scrub';
import { headerValue, splitSipMessage } from '@/apps/sip-phone/core/sip-flow';
import {
  startCallRecording,
  type CallRecorder,
  type CallRecording,
  type RecordingSettings,
} from '@/apps/sip-phone/adapters/call-recorder';

/** The Call-ID of a SIP message, if it is one. */
function sipCallId(text: string): string | undefined {
  return text === '' ? undefined : headerValue(splitSipMessage(text), 'Call-ID');
}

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
  readonly call: (target: string, choice?: MicrophoneChoice, options?: CallOptions) => void;
  /**
   * Hangs up, or stops a call that is still connecting. While a callback is due or ringing,
   * gives up on it or turns it down.
   */
  readonly hangUp: () => void;
  /** Answers the ringing callback, with the microphone the call used. */
  readonly answer: () => void;
  /**
   * Whether the microphone is muted: during a call, the call's own state; before one, whether
   * the next call starts muted. It carries on from one call to the next.
   */
  readonly muted: boolean;
  /** Mutes or unmutes the microphone, during a call or for the next one. */
  readonly toggleMute: () => void;
  /** Sends one DTMF digit during a call, and adds its tone to the visitor's recording. */
  readonly sendDigit: (digit: string) => void;
}

/** What else a call asks for. */
export interface CallOptions {
  /**
   * For an app that calls back (a session with `callsBack`), the seconds it should wait. The
   * phone sends it only to such an app.
   */
  readonly callbackDelaySeconds?: number;
}

/** How {@link useWebPhone} records the visitor's own copy of each answered call. */
export interface WebPhoneRecording {
  /** The codec, container, channels, bitrate and sample rate to record. */
  readonly settings: Omit<RecordingSettings, 'keep'>;
  /** Called once with each finished recording, by the id of its call's record. */
  readonly onRecorded: (callId: string, recording: CallRecording) => void;
  /** Starts a recording; defaults to the browser's, {@link startCallRecording}. */
  readonly start?: typeof startCallRecording;
}

/** Options of {@link useWebPhone}. */
export interface WebPhoneOptions {
  /** Called once with each call that finishes, with its cleaned SIP log, for a call history. */
  readonly onCallEnd?: (call: CallRecord) => void;
  /** Records each answered call in the browser, when given; nothing is recorded without it. */
  readonly recording?: WebPhoneRecording | undefined;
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
  const recordingRef = useRef(options.recording);
  const callCount = useRef(0);
  // The answered call's recording, which key tones are added to.
  const activeRecorder = useRef<Promise<CallRecorder | undefined> | undefined>(undefined);
  // Muted for the next call: set before a call, and kept from the last one.
  const [mutedNext, setMutedNext] = useState(false);
  const mutedNextRef = useRef(mutedNext);
  useEffect(() => {
    mutedNextRef.current = mutedNext;
    stateRef.current = state;
    configRef.current = config;
    createRef.current = createAdapter;
    onCallEndRef.current = options.onCallEnd;
    recordingRef.current = options.recording;
  });

  // An unmounted phone drops its call and releases the microphone.
  useEffect(() => () => adapter.current?.close(), []);

  // Answers the ringing callback; set by the call that waits for it.
  const answerRef = useRef<(() => void) | undefined>(undefined);

  const call = useCallback(
    (target: string, choice: MicrophoneChoice = {}, options: CallOptions = {}) => {
      // The adapter check also stops a double click before the state reaches the ref.
      if (stateRef.current.status !== 'idle' || adapter.current !== undefined) return;
      dispatch({ type: 'start' });
      setRemoteStream(undefined);
      setSentDigits('');
      setLastCall(undefined);
      /** One call in the history: the visitor's own, then, for an app that calls back, its callback. */
      interface Leg {
        readonly id: string;
        /** Set at the leg's first SIP message for a callback, which can come much later. */
        startedAt: number | undefined;
        answeredAt: number | undefined;
        readonly log: LoggedMessage[];
        readonly incoming: boolean;
        recorder: Promise<CallRecorder | undefined> | undefined;
        /** How the call is recorded, as set when it was answered; later changes leave it be. */
        recording: WebPhoneRecording | undefined;
        /** The Call-ID of the leg's first SIP message, which its later messages share. */
        callId: string | undefined;
        /** The record handed on once the leg ended; a message that comes later updates it. */
        record: CallRecord | undefined;
      }
      const newLeg = (incoming: boolean): Leg => {
        callCount.current += 1;
        const startedAt = Date.now();
        return {
          id: `${startedAt}-${callCount.current}`,
          startedAt: incoming ? undefined : startedAt,
          answeredAt: undefined,
          log: [],
          incoming,
          recorder: undefined,
          recording: undefined,
          callId: undefined,
          record: undefined,
        };
      };
      let leg = newLeg(false);
      // Legs that ended, by Call-ID: the last answers of a call can arrive after the next began.
      const endedLegs = new Map<string, Leg>();
      // What the call sends in the visitor's place: their microphone, or silence.
      let localStream: MediaStream | undefined;
      // Set once the session says the call skips the bridge.
      let direct = false;
      // Who owns each address the call's messages name, for its log (core/scrub.ts).
      const names: AddressNames = new Map();
      const far = () => (direct ? 'server' : 'asterisk');
      const finish = (problem?: CallProblem) => {
        const endedAt = Date.now();
        const { answeredAt } = leg;
        const startedAt = leg.startedAt ?? endedAt;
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
        // A call never answered goes by the setting as it ended.
        const recording = answeredAt === undefined ? recordingRef.current : leg.recording;
        const record: CallRecord = {
          id: leg.id,
          target,
          startedAt,
          endedAt,
          result,
          log: [...leg.log],
          ...(direct ? { direct: true } : {}),
          ...(leg.incoming ? { incoming: true } : {}),
          ...(recording === undefined ? { recordingOff: true } : {}),
        };
        leg.record = record;
        if (leg.callId !== undefined) endedLegs.set(leg.callId, leg);
        onCallEndRef.current?.(record);
      };
      /** Stops the leg's recording and hands it on, once it is written. */
      const stopRecording = () => {
        const { id, recorder, recording } = leg;
        if (activeRecorder.current === recorder) activeRecorder.current = undefined;
        void recorder
          ?.then((started) => started?.stop())
          .then(
            (done) => {
              if (done !== undefined) recording?.onRecorded(id, done);
            },
            () => undefined,
          );
      };
      const current = createRef.current();
      adapter.current = current;
      const isCurrent = () => adapter.current === current;
      current.subscribeTraffic?.((traffic) => {
        // Keepalives (empty lines) are not SIP messages, and the ladder has nothing to draw.
        if (traffic.direction !== 'refused' && traffic.text.trim() === '') return;
        const callId = sipCallId(traffic.text);
        const ended = callId === undefined ? undefined : endedLegs.get(callId);
        if (ended?.record !== undefined) {
          // A late message of a call already in the history, such as its answer to a BYE.
          if (ended.log.length >= maxLogMessages) return;
          ended.log.push(logMessage(traffic, Date.now() - ended.record.startedAt, names, far()));
          ended.record = { ...ended.record, log: [...ended.log] };
          onCallEndRef.current?.(ended.record);
          return;
        }
        if (!isCurrent() || leg.log.length >= maxLogMessages) return;
        const now = Date.now();
        leg.startedAt ??= now;
        leg.callId ??= callId;
        leg.log.push(logMessage(traffic, now - leg.startedAt, names, far()));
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
          leg.answeredAt = Date.now();
          setRemoteStream(event.remoteStream);
          const recording = recordingRef.current;
          leg.recording = recording;
          if (recording !== undefined && localStream !== undefined) {
            const start = recording.start ?? startCallRecording;
            // A recording that can't start leaves the call alone.
            leg.recorder = start(localStream, event.remoteStream, recording.settings).catch(
              () => undefined,
            );
            activeRecorder.current = leg.recorder;
          }
          const muted = mutedNextRef.current;
          if (muted) current.setMuted(true);
          dispatch({ type: 'answered', at: leg.answeredAt, muted });
          return;
        }
        if (event.type === 'awaiting-callback') {
          // The app's own call is over and goes in the history; its callback is a call of its own.
          stopRecording();
          setRemoteStream(undefined);
          setMicrophone(undefined);
          localStream = undefined;
          finish();
          leg = newLeg(true);
          setSentDigits('');
          dispatch({ type: 'awaiting-callback', dueAt: Date.now() + event.seconds * 1000 });
          return;
        }
        // The callback starts with its INVITE, logged just before, or now if nothing was logged.
        if (event.type === 'incoming') leg.startedAt ??= Date.now();
        if (event.type === 'ended' || event.type === 'failed') {
          stopRecording();
          answerRef.current = undefined;
          adapter.current = undefined;
          setRemoteStream(undefined);
          setMicrophone(undefined);
          // A callback that never rang isn't a call: there is nothing to keep.
          if (!leg.incoming || leg.startedAt !== undefined) {
            finish(event.type === 'failed' ? event.problem : undefined);
          }
        }
        dispatch(event);
      });
      const silence = { none: true } as const;
      /** Asks for the microphone `choice` names, or silence when the visitor allows it. */
      const ask = (wanted: MicrophoneChoice) =>
        current.requestMicrophone(wanted).then(
          (stream) => ({ stream, silent: wanted.none === true }),
          (error: unknown) =>
            wanted.orSilence === true && isCurrent()
              ? current.requestMicrophone(silence).then((stream) => ({ stream, silent: true }))
              : Promise.reject(error),
        );
      const takeStream = ({ stream, silent }: { stream: MediaStream; silent: boolean }) => {
        localStream = stream;
        if (!silent) setMicrophone(stream);
      };
      answerRef.current = () => {
        if (stateRef.current.status !== 'incoming' || current.answer === undefined) return;
        dispatch({ type: 'answer' });
        // The callback answers with the call's microphone, or with silence if it is refused now.
        ask({ ...choice, orSilence: true }).then(
          (asked) => {
            if (!isCurrent()) return;
            takeStream(asked);
            current.answer?.();
          },
          () => isCurrent() && current.hangUp(),
        );
      };
      ask(choice).then((asked) => {
        if (!isCurrent()) return;
        takeStream(asked);
        dispatch({ type: 'microphone-ready' });
        configRef.current.getSession(target).then((session) => {
          direct = session.direct === true;
          if (!isCurrent()) return;
          const delay = options.callbackDelaySeconds;
          current.start(
            session.callsBack === true && delay !== undefined
              ? { ...session, callbackDelaySeconds: delay }
              : session,
          );
        }, giveUp);
      }, giveUp);
    },
    [],
  );

  const hangUp = useCallback(() => {
    const current = adapter.current;
    if (current === undefined) return;
    dispatch({ type: 'hang-up' });
    current.hangUp();
  }, []);

  const answer = useCallback(() => answerRef.current?.(), []);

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
    void activeRecorder.current?.then((recorder) => recorder?.tone(digit));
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
    answer,
    toggleMute,
    sendDigit,
  };
}
