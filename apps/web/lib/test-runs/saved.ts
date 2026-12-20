/**
 * The CI runs saved in the repo by `scripts/pull-test-runs.mjs`, checked against the schema when
 * the module loads. For the server only: the file is large.
 *
 * @packageDocumentation
 */

import { savedRunsSchema, type FullRun, type HistoryEntry } from './model';
import raw from './saved-runs.json';

/** Runs from before CI uploaded `test-results`, and what shows when GitHub cannot be reached. */
export const savedRuns: { runs: FullRun[]; history: HistoryEntry[] } = savedRunsSchema.parse(raw);
