'use client';

/**
 * The interactive part of `/tests`: the runner, the run history and the run browser.
 *
 * @packageDocumentation
 */

import { useCallback, useEffect, useState } from 'react';
import {
  maxRuns,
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
 * which opens on it with its filters cleared and drops the oldest, and to the end of the
 * history chart, and the page scrolls to it. They are gone after a reload.
 */
export function TestLab({
  runs,
  history,
  runner,
}: {
  /** Full CI runs, newest first. */
  runs: readonly TestRun[];
  /** Totals of every CI run, oldest first. */
  history: readonly HistoryEntry[];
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

  const [latest] = runs;
  return (
    <>
      {latest ? <TestRunner latest={latest} runner={runner} onFinish={onFinish} /> : null}
      <RunHistory history={[...history, ...finished.map(runTotals).reverse()]} />
      {/* A new key starts the browser afresh on the newest run. */}
      <TestRunBrowser key={finished.length} runs={[...finished, ...runs].slice(0, maxRuns)} />
    </>
  );
}
