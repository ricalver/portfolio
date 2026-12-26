'use client';

/**
 * `useCallHistory`: the phone's list of finished calls, kept in `sessionStorage` so it lasts
 * across pages and reloads but not past the browser session, and never longer than its
 * lifetime after each call.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import {
  loadHistory,
  nextExpiry,
  pruneHistory,
  saveHistory,
  type CallRecord,
} from '@/apps/sip-phone/core/call-history';

/** What {@link useCallHistory} gives the phone. */
export interface CallHistoryStore {
  /** The calls, newest first. */
  readonly calls: readonly CallRecord[];
  /** Adds a call that just finished. */
  readonly add: (call: CallRecord) => void;
  /**
   * The browser's own recordings, by call id. They stay in memory only, so they are gone after
   * a reload, and each goes when its call leaves the history.
   */
  readonly recordings: ReadonlyMap<string, CallRecording>;
  /** Keeps a finished recording with its call. */
  readonly addRecording: (callId: string, recording: CallRecording) => void;
}

/** The browser's session storage, or `undefined` where there is none or it is refused. */
function sessionStore(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/**
 * Keeps the call history. It is read from storage on the first render, with expired calls
 * dropped, and each call leaves the list once `lifetimeMinutes` have passed since it ended.
 *
 * @param lifetimeMinutes - How long a call stays after it ends.
 * @returns The calls and a way to add one.
 */
export function useCallHistory(lifetimeMinutes: number): CallHistoryStore {
  const lifetimeMs = lifetimeMinutes * 60_000;
  // Read once, on the first render: the phone renders in the browser only.
  const [calls, setCalls] = useState<readonly CallRecord[]>(() => {
    const storage = sessionStore();
    return storage === undefined ? [] : loadHistory(storage, Date.now(), lifetimeMs);
  });

  // Drops each call when its time is up, in this tab and in storage.
  const [recordings, setRecordings] = useState<ReadonlyMap<string, CallRecording>>(() => new Map());

  const addRecording = useCallback((callId: string, recording: CallRecording) => {
    setRecordings((current) => new Map(current).set(callId, recording));
  }, []);

  useEffect(() => {
    const expiry = nextExpiry(calls, lifetimeMs);
    if (expiry === undefined) return;
    const timer = setTimeout(
      () => {
        const kept = pruneHistory(calls, Date.now(), lifetimeMs);
        // A recording goes with its call.
        setRecordings((current) => {
          const left = [...current].filter(([id]) => kept.some((call) => call.id === id));
          return left.length === current.size ? current : new Map(left);
        });
        const storage = sessionStore();
        if (storage !== undefined) saveHistory(storage, kept);
        setCalls(kept);
      },
      Math.max(0, expiry - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [calls, lifetimeMs]);

  const add = useCallback(
    (call: CallRecord) => {
      setCalls((current) => {
        const next = pruneHistory([call, ...current], Date.now(), lifetimeMs);
        const storage = sessionStore();
        if (storage !== undefined) saveHistory(storage, next);
        return next;
      });
    },
    [lifetimeMs],
  );

  // Calls dropped for want of room take their recordings with them too.
  const shown = useMemo(
    () => new Map([...recordings].filter(([id]) => calls.some((call) => call.id === id))),
    [recordings, calls],
  );

  return { calls, add, recordings: shown, addRecording };
}
