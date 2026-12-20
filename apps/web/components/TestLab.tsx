'use client';

/**
 * The interactive part of `/tests`: the demo runner and the run browser, sharing their runs.
 *
 * @packageDocumentation
 */

import { useMemo, useState } from 'react';
import type { RunFile, TestRun } from '@/lib/test-runs/model';
import { DemoRunner } from './DemoRunner';
import { TestRunBrowser } from './TestRunBrowser';

/**
 * Holds the runs a visitor finished on this page. Each one goes to the top of the run browser,
 * which opens on it with its filters cleared. They are gone after a reload.
 */
export function TestLab({ file }: { file: RunFile }) {
  const [finished, setFinished] = useState<TestRun[]>([]);
  const shown = useMemo(() => ({ ...file, runs: [...finished, ...file.runs] }), [file, finished]);
  return (
    <>
      <DemoRunner file={file} onFinish={(run) => setFinished((runs) => [run, ...runs])} />
      {/* A new key starts the browser afresh on the newest run. */}
      <TestRunBrowser key={finished.length} file={shown} />
    </>
  );
}
