/**
 * The runs saved in the repo by `scripts/pull-test-runs.mjs`, checked against the schema when the
 * module loads. For the server only: the file is large.
 *
 * @packageDocumentation
 */

import { isFullRun, savedRunsSchema, type FullRun, type HistoryEntry, type Report } from './model';
import raw from './saved-runs.json';

const saved = savedRunsSchema.parse(raw);

/** Every saved run, oldest first. */
export const savedHistory: HistoryEntry[] = saved.history.map((run) => ({
  ...run,
  detailed: run.id in saved.reports,
}));

/** A saved run with its full report, or null when there is no such run or it kept only totals. */
export function savedRun(id: string): FullRun | null {
  const about = saved.history.find((run) => run.id === id);
  const packed = saved.reports[id];
  if (!about || !packed) return null;
  const { name, url, branch, commit, startedAt, durationMs } = about;
  const report: Report = {
    ...{ commit, startedAt, durationMs, projects: packed.projects },
    ...{ tests: [], results: {}, blocks: [], codeOf: {} },
    ...(packed.logs ? { logs: packed.logs } : {}),
  };
  const blockAt = new Map<number, number>();
  for (const [testIndex, blockIndex, results] of packed.tests) {
    const test = saved.tests[testIndex]!;
    if (!blockAt.has(blockIndex)) {
      blockAt.set(blockIndex, report.blocks.push(saved.blocks[blockIndex]!) - 1);
    }
    report.tests.push(test);
    report.results[test.id] = results;
    report.codeOf[test.id] = blockAt.get(blockIndex)!;
  }
  return { id, name, ...(url ? { url } : {}), branch, report };
}

/** The newest saved run of every test on `main`. */
export const savedLive: FullRun = savedRun(saved.live)!;

/**
 * The newest saved run of every test on any branch. Local servers and tests replay it, so tests
 * that are not on `main` yet can be tried too.
 */
export const savedNewest: FullRun =
  savedRun(
    saved.history.findLast(({ id }) => {
      const report = saved.reports[id];
      return report && isFullRun(report);
    })?.id ?? saved.live,
  ) ?? savedLive;

/** What the saved runs alone have to show. */
export const savedRuns = {
  live: savedLive,
  history: savedHistory,
  checkedAt: saved.checkedAt,
};
