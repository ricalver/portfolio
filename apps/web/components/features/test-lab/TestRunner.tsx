'use client';

/**
 * Starts test runs on `/tests`: menus to pick tests and browsers, and the run's progress.
 *
 * @packageDocumentation
 */

import {
  CheckIcon,
  CircleIcon,
  LoaderIcon,
  MinusIcon,
  PlayIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useRunProgress } from '@/lib/test-runs/client';
import {
  countLabel,
  countRun,
  type FullRun,
  type Runner,
  type RunStep,
  type TestRun,
} from '@/lib/test-runs/model';
import {
  browserProjects,
  planRun,
  runnableTests,
  starterSelection,
  type Selection,
} from '@/lib/test-runs/selection';
import { RunLink } from './RunLink';
import { BrowserMenu, TestMenu } from './TestPicker';

/** What `POST /api/test-runs` answers. */
interface StartAnswer {
  status: string;
  id?: string;
  url?: string;
  waitSeconds?: number;
}

/** The run whose progress shows. */
interface FollowedRun {
  id: string;
  url: string | undefined;
  /** False for another visitor's run, whose results are not handed over. */
  mine: boolean;
}

const refusals: Record<string, string> = {
  'daily-limit': 'Visitors have used up today’s runs. They start again at midnight UTC.',
  wait: 'Your last run ended a moment ago.',
};

/** Refusals because a run is going: another visitor's, or this one's from another tab. */
const inProgress = ['busy', 'running'];

const stepMarks: Record<RunStep['state'], { Icon: typeof CheckIcon; label: string; tint: string }> =
  {
    passed: { Icon: CheckIcon, label: 'Done:', tint: 'text-primary' },
    failed: { Icon: XIcon, label: 'Failed:', tint: 'text-destructive' },
    skipped: { Icon: MinusIcon, label: 'Skipped:', tint: '' },
    running: { Icon: LoaderIcon, label: 'Running:', tint: 'motion-safe:animate-spin' },
    waiting: { Icon: CircleIcon, label: 'Waiting:', tint: 'opacity-40' },
  };

/** A wait as people say it: `45 s`, `9 min`. */
const waitLabel = (seconds: number) =>
  seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;

/**
 * Lets a visitor pick tests and browsers and run them for real: the site's server starts a
 * GitHub Actions job, and this shows its steps until the results are in. `onFinish` gets the
 * finished run. While another visitor's run is going, it says so and shows the steps of that one.
 *
 * Screen readers hear the current step and the result through a polite live region.
 */
export function TestRunner({
  latest,
  runner,
  onFinish,
}: {
  /** The newest full run of `main`, whose tests are the ones to pick from. */
  latest: TestRun;
  /** Who runs the tests, and on what terms. */
  runner: Runner;
  /** Gets each finished run of this visitor, once. */
  onFinish: (run: FullRun) => void;
}) {
  const { mode, branch } = runner;
  const [selection, setSelection] = useState<Selection>(() => starterSelection(latest));
  const [followed, setFollowed] = useState<FollowedRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  const [refusedAsBusy, setRefusedAsBusy] = useState(false);
  // Times, not counters, so the wait stays right however late a timer fires.
  const [nextAt, setNextAt] = useState(0);
  const [now, setNow] = useState(0);
  const reported = useRef<string | null>(null);

  const { data: progress, error } = useRunProgress(
    followed?.id ?? null,
    mode === 'simulated' ? 500 : 5000,
  );
  const tests = useMemo(() => runnableTests(latest), [latest]);
  const { count } = useMemo(() => planRun(latest, selection), [latest, selection]);

  const ended = progress?.status === 'done' || progress?.status === 'failed';
  const running = starting || (followed?.mine === true && !ended);
  // Another visitor's run. If it can't be followed any longer, asking again is the way to know.
  const blocked = followed?.mine === false && !ended && !error;
  const waitSeconds = Math.max(0, Math.ceil((nextAt - now) / 1000));
  const waiting = waitSeconds > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  // When a run ends, start the wait and hand the run over, once.
  const finished = progress?.run;
  useEffect(() => {
    if (!followed?.mine || !ended || reported.current === followed.id) return;
    reported.current = followed.id;
    const time = Date.now();
    setNow(time);
    setNextAt(time + runner.waitSeconds * 1000);
    if (finished) onFinish(finished);
  }, [followed, ended, finished, onFinish, runner.waitSeconds]);

  async function start() {
    setStarting(true);
    setProblem('');
    setRefusedAsBusy(false);
    setFollowed(null);
    try {
      const response = await fetch('/api/test-runs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tests: [...selection.testIds],
          projects: [...selection.projects],
        }),
      });
      const answer = (await response.json()) as StartAnswer;
      if (answer.waitSeconds) {
        const time = Date.now();
        setNow(time);
        setNextAt(time + answer.waitSeconds * 1000);
      }
      const busy = inProgress.includes(answer.status);
      setRefusedAsBusy(busy);
      if (answer.id && (response.status === 202 || busy)) {
        setFollowed({ id: answer.id, url: answer.url, mine: answer.status !== 'busy' });
      } else if (!busy)
        setProblem(refusals[answer.status] ?? 'The run did not start. Try again later.');
    } catch {
      setProblem('The run did not start. Check your connection and try again.');
    } finally {
      setStarting(false);
    }
  }

  const steps = progress?.steps ?? [];
  const stepsDone = steps.filter(({ state }) => state !== 'waiting' && state !== 'running').length;
  const percent = ended ? 100 : (stepsDone / (steps.length || 1)) * 100;

  let status = problem || 'Not started.';
  if (starting) {
    status = 'Starting the run.';
  } else if (finished) {
    const { passed, failed, skipped } = countRun(finished).overall;
    const counts = `${passed} passed, ${failed} failed, ${skipped} skipped.`;
    status = followed?.mine ? `Done: ${counts}` : `The other test is done: ${counts}`;
  } else if (progress?.status === 'failed') {
    status = `The ${followed?.mine ? 'run' : 'other test'} ended without results.`;
  } else if (error) {
    status = 'Lost touch with the run. Trying again.';
  } else if (followed) {
    const step = steps.find(({ state }) => state === 'running');
    status = step ? `${step.name}.` : 'Waiting for a GitHub Actions runner.';
  }

  return (
    <section className="run-card" aria-labelledby="runner-title">
      <h2 id="runner-title">Run the tests</h2>
      <p className="run-note">
        {mode === 'github' ? (
          <>
            This starts a real GitHub Actions job: it builds <code>{branch}</code>, the version this
            site runs, and tests that copy, which takes a minute or more, and several with IVR
            tests. The live site is never touched. One run goes at a time, and you can start your
            next one {waitLabel(runner.waitSeconds)} after yours ends.
          </>
        ) : mode === 'simulated' ? (
          <>
            <Badge variant="outline" className="demo-badge">
              Simulated
            </Badge>{' '}
            This server has no GitHub access, so it replays results from CI{' '}
            {latest.name.toLowerCase()}. The live site starts a real GitHub Actions job.
          </>
        ) : (
          'Starting runs is switched off right now. You can still browse the CI runs below.'
        )}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <TestMenu
          tests={tests}
          picked={selection.testIds}
          onChange={(testIds) => setSelection((current) => ({ ...current, testIds }))}
          disabled={running}
        />
        <BrowserMenu
          projects={browserProjects(latest)}
          picked={selection.projects}
          onChange={(projects) => setSelection((current) => ({ ...current, projects }))}
          disabled={running}
        />
        <Button
          onClick={() => void start()}
          disabled={mode === 'off' || running || blocked || waiting || count === 0}
          className="h-11 px-5 text-base font-semibold"
        >
          <PlayIcon aria-hidden="true" />
          {running ? 'Running…' : `Run ${countLabel(count, 'test')}`}
        </Button>
        {waiting && !running ? (
          <p className="m-0 flex h-11 items-center gap-1 text-sm text-muted-foreground">
            Next run in <span className="tabular-nums">{waitLabel(waitSeconds)}</span>
          </p>
        ) : null}
      </div>
      <p className="mt-2 mb-0 text-sm text-muted-foreground">
        {count === 0
          ? 'Nothing to run: pick at least one test, and a browser unless it is an API or IVR test.'
          : 'A test counts once for each browser it runs in. API and IVR tests run once, without a browser.'}
      </p>

      {refusedAsBusy && !ended ? (
        <Alert className="mt-4 border-(--provisional) text-base">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-base text-foreground">
            Another test is already in progress. Please try again later.
          </AlertDescription>
        </Alert>
      ) : null}

      {followed ? (
        <>
          <p id="runner-progress" className="mt-4 mb-1.5 text-sm font-semibold">
            {followed.mine ? 'Progress' : 'Progress of the other test'}
            {steps.length ? `: ${stepsDone} of ${countLabel(steps.length, 'step')}` : ''}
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
        {finished && followed?.mine ? <a href="#browser-title">See the results</a> : null}
      </p>

      {steps.length > 0 ? (
        <ol className="run-log" aria-label="Job steps" tabIndex={0}>
          {steps.map((step, index) => {
            const { Icon, label, tint } = stepMarks[step.state];
            return (
              <li key={index}>
                <Icon role="img" aria-label={label} className={`mt-1 size-3.5 ${tint}`} />
                <span>{step.name}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {followed?.url && (steps.length > 0 || ended) ? (
        <p className="mt-3 mb-0">
          <RunLink url={followed.url}>See it on GitHub</RunLink>
        </p>
      ) : null}
    </section>
  );
}
