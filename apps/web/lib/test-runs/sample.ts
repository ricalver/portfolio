/**
 * The prototype's sample runs, checked against the schema when the module loads.
 *
 * @packageDocumentation
 */

import { runFileSchema, type RunFile } from './model';
import raw from './sample-runs.json';

/**
 * Two runs of the real test list with made-up timings: a passing run of `develop` and a feature
 * branch run with two WebKit failures, so the browser has something to show either way.
 */
export const sampleRuns: RunFile = runFileSchema.parse(raw);
