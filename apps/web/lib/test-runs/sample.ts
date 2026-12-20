/**
 * The prototype's sample runs, checked against the schema when the module loads.
 *
 * @packageDocumentation
 */

import { runFileSchema, type RunFile } from './model';
import raw from './sample-runs.json';

/**
 * Three runs of `develop` over the real test list with made-up timings, one with two WebKit
 * failures so the browser has something to show either way, and the totals of earlier runs.
 */
export const sampleRuns: RunFile = runFileSchema.parse(raw);
