/**
 * Reads test runs from this site's API, for the components on `/tests`.
 *
 * @packageDocumentation
 */

import useSWR, { type SWRResponse } from 'swr';
import type { HistoryEntry, RunProgress } from './model';

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as T;
}

/** What `GET /api/test-runs` answers. */
export interface RunList {
  /** Every run, oldest first. */
  history: HistoryEntry[];
  /** When GitHub was last asked for its runs. */
  checkedAt: string;
}

/**
 * The list of runs, read once per visit. The page does not wait for it, because the server may have
 * to ask GitHub first.
 */
export function useRunList(): SWRResponse<RunList, Error> {
  return useSWR<RunList, Error>('/api/test-runs', fetchJson<RunList>, {
    revalidateIfStale: false,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    errorRetryInterval: 5000,
  });
}

const ended = (progress: RunProgress | undefined) =>
  progress?.status === 'done' || progress?.status === 'failed';

/**
 * A run's progress and report. Asks again every `pollMs` until the run ends, then never again:
 * a finished run does not change.
 *
 * @param id - The run's id, or null for none.
 * @param pollMs - How often to ask while it is going.
 */
export function useRunProgress(id: string | null, pollMs = 0): SWRResponse<RunProgress, Error> {
  return useSWR<RunProgress, Error>(id && `/api/test-runs/${id}`, fetchJson<RunProgress>, {
    refreshInterval: (latest) => (ended(latest) ? 0 : pollMs),
    revalidateIfStale: false,
    revalidateOnFocus: false,
    errorRetryInterval: 5000,
    dedupingInterval: 250,
  });
}
