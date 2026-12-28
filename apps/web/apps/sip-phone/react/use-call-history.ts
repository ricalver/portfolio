'use client';

/**
 * `useCallHistory`: the phone's list of finished calls, kept in `sessionStorage` so it lasts
 * across pages and reloads but not past the browser session, and never longer than its
 * lifetime after each call: calls older than that are left out when a page loads, and stay while
 * it is open.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import {
  loadHistory,
  pruneHistory,
  saveHistory,
  type CallRecord,
} from '@/apps/sip-phone/core/call-history';

/** What {@link useCallHistory} gives the phone. */
export interface CallHistoryStore {
  /** The calls, newest first. */
  readonly calls: readonly CallRecord[];
  /** Adds a call that just finished, or updates one already listed, by its id. */
  readonly add: (call: CallRecord) => void;
  /**
   * The browser's own recordings, by call id. They stay in memory only, so they are gone after
   * a reload, but not after a visit to a page without the phone. Each goes when its call leaves
   * the history.
   */
  readonly recordings: ReadonlyMap<string, CallRecording>;
  /** Keeps a finished recording with its call. */
  readonly addRecording: (callId: string, recording: CallRecording) => void;
}

/**
 * The recordings, kept outside the hook so they outlast the phone when a page hides it, as the
 * calls themselves do.
 */
const keptRecordings = new Map<string, CallRecording>();

/** The browser's session storage, or `undefined` where there is none or it is refused. */
function sessionStore(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/**
 * Keeps the call history. It is read from storage on the first render, with calls that ended
 * more than `lifetimeMinutes` ago dropped; while the page stays open nothing expires.
 *
 * @param lifetimeMinutes - How long a call stays after it ends, counted when a page loads.
 * @returns The calls and a way to add one.
 */
export function useCallHistory(lifetimeMinutes: number): CallHistoryStore {
  const lifetimeMs = lifetimeMinutes * 60_000;
  // Read once, on the first render: the phone renders in the browser only.
  const [calls, setCalls] = useState<readonly CallRecord[]>(() => {
    const storage = sessionStore();
    return storage === undefined ? [] : loadHistory(storage, Date.now(), lifetimeMs);
  });

  const [recordings, setRecordings] = useState<ReadonlyMap<string, CallRecording>>(
    () => new Map(keptRecordings),
  );

  const addRecording = useCallback((callId: string, recording: CallRecording) => {
    keptRecordings.set(callId, recording);
    setRecordings(new Map(keptRecordings));
  }, []);

  const add = useCallback((call: CallRecord) => {
    setCalls((current) => {
      // Only room limits the list here; the lifetime is checked when a page loads.
      const others = current.filter((listed) => listed.id !== call.id);
      const next = pruneHistory([call, ...others], Date.now(), Number.POSITIVE_INFINITY);
      const storage = sessionStore();
      if (storage !== undefined) saveHistory(storage, next);
      return next;
    });
  }, []);

  // Calls dropped for want of room take their recordings with them too.
  const shown = useMemo(
    () => new Map([...recordings].filter(([id]) => calls.some((call) => call.id === id))),
    [recordings, calls],
  );

  useEffect(() => {
    for (const id of keptRecordings.keys()) {
      if (!calls.some((call) => call.id === id)) keptRecordings.delete(id);
    }
  }, [calls]);

  return { calls, add, recordings: shown, addRecording };
}
