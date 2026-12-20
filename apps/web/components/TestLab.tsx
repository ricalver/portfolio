'use client';

/**
 * The interactive part of `/tests`: the demo runner, the run history and the run browser.
 *
 * @packageDocumentation
 */

import { useMemo, useState } from 'react';
import { latestRuns, type RunFile, type TestRun } from '@/lib/test-runs/model';
import { DemoRunner } from './DemoRunner';
import { RunHistory } from './RunHistory';
import { TestRunBrowser } from './TestRunBrowser';

/**
 * Holds the runs a visitor finished on this page. Each one goes to the top of the run browser,
 * which opens on it with its filters cleared and drops the oldest. They are gone after a reload,
 * and the history chart counts CI runs only.
 */
export function TestLab({ file }: { file: RunFile }) {
  const [finished, setFinished] = useState<TestRun[]>([]);
  const shown = useMemo(
    () => ({ ...file, runs: latestRuns([...finished, ...file.runs]) }),
    [file, finished],
  );
  return (
    <>
      <DemoRunner file={file} onFinish={(run) => setFinished((runs) => [run, ...runs])} />
      <RunHistory history={file.history} />
      {/* A new key starts the browser afresh on the newest run. */}
      <TestRunBrowser key={finished.length} file={shown} />
    </>
  );
}
