'use client';

/**
 * The simulated test run on `/tests`: menus to pick tests and browsers, and the job's progress.
 *
 * @packageDocumentation
 */

import { CheckIcon, MinusIcon, PlayIcon, XIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  countLabel,
  demoCooldownMs,
  demoRun,
  demoSteps,
  pickedResults,
  starterSelection,
  stepEndTimes,
  type DemoSelection,
  type DemoStep,
} from '@/lib/test-runs/demo-run';
import { formatDuration, type RunFile, type TestRun } from '@/lib/test-runs/model';
import { BrowserMenu, TestMenu } from './TestPicker';

/** A started run: what it plays, and when. */
interface Playback {
  steps: DemoStep[];
  /** When each step shows, counted from the start. */
  endsAt: number[];
  startedAt: number;
  /** What the run browser gets once the last step shows. */
  run: TestRun;
}

/**
 * Lets a visitor pick tests and browsers, then plays back a run of them: a job log that fills
 * in line by line, a progress bar, a summary and a short wait before the next run. Nothing
 * really runs; the panel says so. `onFinish` gets the finished run.
 *
 * Screen readers hear each setup step and the result through a polite live region, not every
 * test line.
 */
export function DemoRunner({
  file,
  onFinish,
}: {
  file: RunFile;
  onFinish: (run: TestRun) => void;
}) {
  const [selection, setSelection] = useState<DemoSelection>(() => starterSelection(file));
  // Times, not counters: what shows is worked out from how long ago the run started, so the
  // panel stays right however late a timer fires (or however far a test's fake clock jumps).
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [now, setNow] = useState(0);
  const started = useRef(0);
  const reported = useRef<string | null>(null);
  const logRef = useRef<HTMLOListElement>(null);

  const picked = useMemo(() => pickedResults(file, selection).length, [file, selection]);
  const steps = playback?.steps ?? [];
  const runTime = playback?.endsAt.at(-1) ?? 0;
  const elapsed = playback ? now - playback.startedAt : 0;
  const shown = playback ? playback.endsAt.filter((at) => at <= elapsed).length : 0;
  const running = playback !== null && shown < steps.length;
  const done = playback !== null && !running;
  const cooldownLeft = done ? Math.max(0, runTime + demoCooldownMs - elapsed) : 0;
  const ticking = running || cooldownLeft > 0;

  // While the run plays or the wait counts down, check the clock four times a second.
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [ticking]);

  // Hand over each finished run once.
  useEffect(() => {
    if (!done || !playback || reported.current === playback.run.id) return;
    reported.current = playback.run.id;
    onFinish(playback.run);
  }, [done, playback, onFinish]);

  // Keep the newest line in view inside the log, without moving the page.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [shown]);

  const visible = steps.slice(0, shown);
  const results = visible.flatMap((step) => step.result ?? []);
  const total = steps.filter((step) => step.kind === 'test').length;
  const passed = results.filter((result) => result.status === 'passed').length;
  const skipped = results.filter((result) => result.status === 'skipped').length;
  const testTime = results.reduce((sum, result) => sum + result.durationMs, 0);
  const lastPhase = visible.findLast((step) => step.kind === 'phase');
  const percent = total ? (results.length / total) * 100 : 0;

  let status = 'Not started.';
  if (running) status = lastPhase ? `${lastPhase.text}.` : 'Starting the run.';
  if (done) {
    const skips = skipped ? `, ${skipped} skipped,` : '';
    status = `Done: ${passed} of ${total} passed${skips} in ${formatDuration(testTime)}.`;
  }

  function start() {
    const startedAt = Date.now();
    const nextSteps = demoSteps(file, selection);
    started.current += 1;
    setPlayback({
      steps: nextSteps,
      endsAt: stepEndTimes(nextSteps),
      startedAt,
      run: demoRun(file, selection, { number: started.current, startedAt: new Date(startedAt) }),
    });
    setNow(startedAt);
  }

  return (
    <section className="run-card" aria-labelledby="runner-title">
      <h2 id="runner-title">Run the tests</h2>
      <p className="run-note">
        <Badge variant="outline" className="demo-badge">
          Demo
        </Badge>{' '}
        Nothing really runs yet: this plays back recorded results, sped up for long runs. The real
        button would start a GitHub Actions job against the live site, with a limit on how often
        each visitor can run it.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <TestMenu
          file={file}
          picked={selection.testIds}
          onChange={(testIds) => setSelection((current) => ({ ...current, testIds }))}
          disabled={running}
        />
        <BrowserMenu
          file={file}
          picked={selection.projects}
          onChange={(projects) => setSelection((current) => ({ ...current, projects }))}
          disabled={running}
        />
        <Button
          onClick={start}
          disabled={running || cooldownLeft > 0 || picked === 0}
          className="h-11 px-5 text-base font-semibold"
        >
          <PlayIcon aria-hidden="true" />
          {running ? 'Running…' : `Run ${countLabel(picked, 'test')}`}
        </Button>
        {cooldownLeft > 0 ? (
          <p className="m-0 flex h-11 items-center gap-1 text-sm text-muted-foreground">
            Next run in <span className="tabular-nums">{Math.ceil(cooldownLeft / 1000)} s</span>
          </p>
        ) : null}
      </div>
      <p className="mt-2 mb-0 text-sm text-muted-foreground">
        {picked === 0
          ? 'Nothing to run: pick at least one test and a browser it runs in. API tests need API.'
          : 'A test counts once for each browser it runs in.'}
      </p>

      {playback ? (
        <>
          <p id="runner-progress" className="mt-4 mb-1.5 text-sm font-semibold">
            Progress: {results.length} of {countLabel(total, 'test')}
          </p>
          <Progress
            aria-labelledby="runner-progress"
            aria-valuenow={Math.round(percent)}
            value={percent}
          />
        </>
      ) : null}

      <p className="mt-3 mb-0 font-semibold">
        <span role="status">{status}</span>{' '}
        {done ? <a href="#browser-title">See the results</a> : null}
      </p>

      {visible.length > 0 ? (
        <ol className="run-log" ref={logRef} aria-label="Job log" tabIndex={0}>
          {visible.map((step, index) => (
            <li key={index} className={`log-${step.kind}`}>
              {step.result?.status === 'failed' ? (
                <XIcon role="img" aria-label="Failed:" className="mt-1 size-3.5 text-destructive" />
              ) : step.result?.status === 'skipped' ? (
                <MinusIcon role="img" aria-label="Skipped:" className="mt-1 size-3.5" />
              ) : step.result ? (
                <CheckIcon role="img" aria-label="Passed:" className="mt-1 size-3.5 text-primary" />
              ) : null}
              <span>{step.text}</span>
              {step.result ? (
                <span className="text-muted-foreground">
                  {formatDuration(step.result.durationMs)}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
