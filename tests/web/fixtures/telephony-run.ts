/**
 * A run with telephony tests, for the tests of the `/tests` page.
 *
 * @packageDocumentation
 */

import type { FullRun, TestCase } from '@/lib/test-runs/model';
import { savedLive } from '@/lib/test-runs/saved';

const telephonyTest = (id: string, title: string, tags: string[]): TestCase => ({
  ...{ id, title, tags, file: 'telephony/ivr/test_ivr.py', line: 68, describe: '' },
  projects: ['ivr'],
});

/** Places a call, so its report has a log. */
export const callTest = telephonyTest('call', 'test_pressing_1_plays_the_sample_prompt', ['@sip']);
/** Places none. */
export const unitTest = telephonyTest('unit', 'test_rejects_zero_calls', []);
/** Waits minutes for a limit, so visitors can't run it. */
export const slowTest = telephonyTest('slow', 'test_a_call_ends_at_the_limit', ['@sip', '@slow']);

const { report } = savedLive;
const own = [callTest, unitTest, slowTest];

/** The newest saved run of `main`, plus the three telephony tests above, all passed. */
export const runWithCalls: FullRun = {
  ...savedLive,
  report: {
    ...report,
    projects: [...report.projects, 'ivr'],
    tests: [...own, ...report.tests],
    results: {
      ...report.results,
      ...Object.fromEntries(own.map(({ id }) => [id, { ivr: ['passed', 3200] as const }])),
    } as FullRun['report']['results'],
    blocks: [...report.blocks, 'def test_pressing_1_plays_the_sample_prompt(call): ...'],
    codeOf: {
      ...report.codeOf,
      ...Object.fromEntries(own.map(({ id }) => [id, report.blocks.length])),
    },
    logs: { [callTest.id]: 'INVITE sip:ivr@[IPv4] SIP/2.0' },
  },
};
