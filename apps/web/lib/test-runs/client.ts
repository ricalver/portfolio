/**
 * Reads a run from this site's API, for the components on `/tests`.
 *
 * @packageDocumentation
 */

import useSWR, { type SWRResponse } from 'swr';
import type { RunProgress } from './model';

async function fetchProgress(path: string): Promise<RunProgress> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return (await response.json()) as RunProgress;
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
  return useSWR<RunProgress, Error>(id && `/api/test-runs/${id}`, fetchProgress, {
    refreshInterval: (latest) => (ended(latest) ? 0 : pollMs),
    revalidateIfStale: false,
    revalidateOnFocus: false,
    errorRetryInterval: 5000,
    dedupingInterval: 250,
  });
}
