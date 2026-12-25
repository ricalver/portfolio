'use client';

/**
 * The interactive part of `/tests`: the runner, the run history and the run browser.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  hasResults,
  isListed,
  runTotals,
  withoutCode,
  type FullRun,
  type HistoryEntry,
  type Runner,
  type TestRun,
} from '@/lib/test-runs/model';
import { RunHistory } from './RunHistory';
import { TestRunBrowser } from './TestRunBrowser';
import { TestRunner } from './TestRunner';

/**
 * Holds the runs a visitor finished on this page. Each one goes to the top of the run browser,
 * which opens on it with its filters cleared, and to the end of the history chart, and the page
 * scrolls to it. After a reload, real ones are listed with the other visitors' runs.
 */
export function TestLab({
  live,
  newest,
  history,
  checkedAt,
  runner,
}: {
  /** The newest full run of `main`, whose tests are the ones to pick from. */
  live: TestRun;
  /** The run to open on. */
  newest: TestRun;
  /** Every run, oldest first. */
  history: readonly HistoryEntry[];
  /** When GitHub was last asked for its runs. */
  checkedAt: string;
  /** Who runs the tests a visitor picks, and on what terms. */
  runner: Runner;
}) {
  const [finished, setFinished] = useState<TestRun[]>([]);
  const onFinish = useCallback(
    (run: FullRun) =>
      setFinished((mine) => [
        { ...withoutCode(run), name: `Your run ${mine.length + 1}` },
        ...mine,
      ]),
    [],
  );
  // To the new run's report, smoothly unless the visitor asked for less motion (globals.css).
  useEffect(() => {
    if (finished.length > 0) document.getElementById('browser-title')?.scrollIntoView();
  }, [finished.length]);

  const all = useMemo(() => {
    const mine = finished.map(runTotals).reverse();
    const ids = new Set(mine.map(({ id }) => id));
    return [...history.filter((run) => isListed(run) && !ids.has(run.id)), ...mine];
  }, [history, finished]);
  return (
    <>
      <TestRunner latest={live} runner={runner} onFinish={onFinish} />
      <RunHistory history={all} checkedAt={checkedAt} />
      {/* A new key starts the browser afresh on the newest run. */}
      <TestRunBrowser
        key={finished.length}
        history={all.filter(hasResults).toReversed()}
        loaded={[...finished, newest]}
      />
    </>
  );
}
