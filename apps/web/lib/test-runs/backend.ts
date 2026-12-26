/**
 * Where test runs come from and who runs them, chosen from the server's environment.
 *
 * @packageDocumentation
 */

import { githubBackend } from './github';
import {
  testedBranch,
  type FullRun,
  type HistoryEntry,
  type Runner,
  type RunProgress,
} from './model';
import { savedRun, savedRuns } from './saved';
import type { Plan } from './selection';
import { simulatedBackend } from './simulated';

/**
 * The outcome of asking for a run: started, or why not. `busy` means another visitor's run is
 * still going, and says which when it is known, so its progress can be shown; `daily-limit` that
 * visitors have used up today's runs.
 */
export type StartResult =
  | { status: 'started'; id: string; url?: string }
  | { status: 'busy'; id?: string; url?: string }
  | { status: 'daily-limit' };

/** A source of test runs. */
export interface TestRunsBackend extends Runner {
  /** The `live` run that {@link TestRunsBackend.list} last had, at once: GitHub is not asked. */
  latest(): FullRun;
  /**
   * The newest full run of a commit on `main`, whose tests visitors pick from, and every finished
   * run on GitHub, oldest first: CI's on any branch, and visitors'. `checkedAt` is when GitHub was
   * asked: runs that finished later may be missing.
   */
  list(): Promise<{ live: FullRun; history: HistoryEntry[]; checkedAt: string }>;
  /**
   * Starts a run.
   *
   * @throws When the run could not be started for a reason that is not the visitor's.
   */
  start(plan: Plan): Promise<StartResult>;
  /** How far a run started here, or listed here, has got. Null for any other id. */
  progress(id: string): Promise<RunProgress | null>;
}

/** Shows the saved runs and starts nothing. */
const offBackend: TestRunsBackend = {
  mode: 'off',
  branch: testedBranch,
  waitSeconds: 0,
  latest: () => savedRuns.live,
  list: () => Promise.resolve(savedRuns),
  start: () => Promise.reject(new Error('Test runs are off: set TEST_RUNS_TOKEN.')),
  progress(id) {
    const run = savedRun(id);
    return Promise.resolve(run ? { status: 'done', steps: [], run } : null);
  },
};

/**
 * Picks the backend from the environment:
 *
 * - `TEST_RUNS=simulate`: simulated, whatever else is set, so tests never start a real job.
 * - `TEST_RUNS_TOKEN` set: real runs on GitHub Actions, of `main`. They use the workflow as it is on
 *   `main`, or on the branch in `TEST_RUNS_REF`.
 * - Otherwise simulated outside production, and off in production, so the live site never
 *   passes a simulation off as a real run.
 *
 * @param env - The environment to read; the process environment by default.
 */
export function backendFromEnv(env: NodeJS.ProcessEnv = process.env): TestRunsBackend {
  if (env.TEST_RUNS === 'simulate') return simulatedBackend();
  const token = env.TEST_RUNS_TOKEN?.trim();
  if (token) {
    const ref = env.TEST_RUNS_REF?.trim();
    return githubBackend({
      token,
      ...(ref ? { workflowRef: ref } : {}),
    });
  }
  return env.NODE_ENV === 'production' ? offBackend : simulatedBackend();
}

// On globalThis, because Next bundles the page and each API route separately, and all of them
// must see the same started runs.
const shared = globalThis as typeof globalThis & { testRunsBackend?: TestRunsBackend };

/** This server's backend, chosen on first use. */
export function testRunsBackend(): TestRunsBackend {
  return (shared.testRunsBackend ??= backendFromEnv());
}
