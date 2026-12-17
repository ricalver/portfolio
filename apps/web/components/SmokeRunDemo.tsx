'use client';

/**
 * The simulated "Run the smoke tests" button on `/tests`.
 *
 * @packageDocumentation
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration, type RunFile } from '@/lib/test-runs/model';
import { demoCooldownMs, smokeDemoSteps, stepEndTimes } from '@/lib/test-runs/smoke-demo';

type Phase = 'idle' | 'running' | 'done';

/**
 * A button that plays back a scripted `@smoke` run: a job log that fills in line by line, a
 * progress bar, a summary, and a cooldown before the next run. Nothing runs; the panel says so.
 *
 * Screen readers hear each setup step and the result through a polite live region, not every
 * test line.
 */
export function SmokeRunDemo({ file }: { file: RunFile }) {
  const steps = useMemo(() => smokeDemoSteps(file), [file]);
  const testCount = steps.filter((step) => step.kind === 'test').length;
  // Times, not counters: what shows is worked out from how long ago the run started, so the
  // panel stays right however late a timer fires (or however far a test's fake clock jumps).
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const logRef = useRef<HTMLOListElement>(null);

  const endsAt = useMemo(() => stepEndTimes(steps), [steps]);
  const runTime = endsAt.at(-1) ?? 0;
  const elapsed = startedAt === null ? 0 : now - startedAt;
  const shown = endsAt.filter((at) => at <= elapsed).length;
  const phase: Phase = startedAt === null ? 'idle' : shown < steps.length ? 'running' : 'done';
  const cooldownLeft = phase === 'done' ? Math.max(0, runTime + demoCooldownMs - elapsed) : 0;
  const ticking = phase === 'running' || cooldownLeft > 0;

  // While the run plays or the cooldown counts down, check the clock four times a second.
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [ticking]);

  // Keep the newest line in view inside the log, without moving the page.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [shown]);

  const visible = steps.slice(0, shown);
  const passed = visible.filter((step) => step.kind === 'test').length;
  const testTime = visible.reduce((sum, step) => sum + (step.durationMs ?? 0), 0);
  const lastPhase = [...visible].reverse().find((step) => step.kind === 'phase');
  const coolingDown = phase === 'done' && cooldownLeft > 0;

  let status = 'Not started.';
  if (phase === 'running') status = lastPhase ? `${lastPhase.text}.` : 'Starting the run.';
  if (phase === 'done') {
    status = `Done: ${passed} of ${testCount} tests passed in ${formatDuration(testTime)}.`;
  }

  function start() {
    const time = Date.now();
    setStartedAt(time);
    setNow(time);
  }

  return (
    <section className="run-card smoke-demo" aria-labelledby="smoke-title">
      <div className="smoke-head">
        <div>
          <h2 id="smoke-title">Run the smoke tests</h2>
          <p className="smoke-note">
            <span className="demo-badge">Demo</span> Nothing runs yet: this plays back a recorded
            run. The real button would start a GitHub Actions job that runs the {testCount}{' '}
            <code>@smoke</code> tests in Chromium against the live site, one run per visitor every
            10 minutes.
          </p>
        </div>
        <div className="smoke-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={start}
            disabled={phase === 'running' || coolingDown}
          >
            {phase === 'running'
              ? 'Running…'
              : phase === 'done'
                ? 'Run again'
                : 'Run the smoke tests'}
          </button>
          {coolingDown ? (
            <p className="smoke-cooldown">
              Next run in <span className="tabular">{Math.ceil(cooldownLeft / 1000)} s</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="smoke-progress">
        <label htmlFor="smoke-progress">
          Progress: {passed} of {testCount} tests
        </label>
        <progress id="smoke-progress" max={testCount} value={passed} />
      </div>

      <p className="smoke-status" role="status" aria-live="polite">
        {status}
      </p>

      {visible.length > 0 ? (
        <ol className="smoke-log" ref={logRef} aria-label="Job log" tabIndex={0}>
          {visible.map((step, index) => (
            <li key={index} className={`log-${step.kind}`}>
              {step.kind === 'test' ? (
                <>
                  <span className="log-mark" aria-hidden="true">
                    ✓
                  </span>
                  <span className="visually-hidden">Passed: </span>
                  <span className="log-text">{step.text}</span>
                  <span className="log-time">{formatDuration(step.durationMs ?? 0)}</span>
                </>
              ) : (
                <span className="log-text">{step.text}</span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
