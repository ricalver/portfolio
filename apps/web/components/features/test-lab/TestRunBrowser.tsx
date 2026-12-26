'use client';

/**
 * The test run browser on `/tests`.
 *
 * @packageDocumentation
 */

import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useInView } from 'react-intersection-observer';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useRunProgress } from '@/lib/test-runs/client';
import {
  countLabel,
  countRun,
  failedOn,
  filterTests,
  formatDateTime,
  formatDuration,
  isTelephony,
  overallStatus,
  projectLabel,
  readableError,
  resultsFor,
  type HistoryEntry,
  type ResultStatus,
  type TestCase,
  type TestFilter,
  type TestRun,
} from '@/lib/test-runs/model';
import { LoadingOver } from './LoadingOver';
import { RunLink } from './RunLink';

const TestCode = dynamic(() => import('./TestCode'), {
  loading: () => <p className="text-muted-foreground">Loading the code…</p>,
});

/** How many tests the list shows at first, and adds each time the visitor nears its end. */
export const pageSize = 20;

/** How many runs the list shows until the visitor expands it. */
export const newestRuns = 3;

const statusWords: Record<ResultStatus, string> = {
  passed: 'Passed',
  failed: 'Failed',
  skipped: 'Skipped',
};

const statusMarks: Record<ResultStatus, string> = { passed: '✓', failed: '✕', skipped: '–' };

/** A status shown as a mark and a word, never by color alone. */
function StatusLabel({ status, compact = false }: { status: ResultStatus; compact?: boolean }) {
  return (
    <span className={`result result-${status}`}>
      <span aria-hidden="true">{statusMarks[status]}</span>
      {compact ? <span className="sr-only">{statusWords[status]}</span> : statusWords[status]}
    </span>
  );
}

/**
 * The newest runs as cards, a menu to narrow them to one branch, and a button that shows the rest
 * in a box that scrolls.
 */
function RunPicker({
  history,
  selected,
  onSelect,
}: {
  history: readonly HistoryEntry[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const id = useId();
  const [branch, setBranch] = useState('');
  const branches = [...new Set(history.map((run) => run.branch))];
  const [expanded, setExpanded] = useState(false);
  const matching = history.filter((run) => !branch || run.branch === branch);
  const shown = expanded ? matching : matching.slice(0, newestRuns);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <p id={`${id}-label`} className="m-0 font-semibold">
          Run <span className="font-normal text-muted-foreground">({matching.length})</span>
        </p>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={`${id}-branch`} className="text-sm font-semibold">
            Branch
          </label>
          <Select
            value={branch || 'all branches'}
            // A branch name cannot hold a space, so this never clashes with a real one.
            onValueChange={(next) => setBranch(next === 'all branches' ? '' : next)}
          >
            <SelectTrigger
              id={`${id}-branch`}
              className="max-w-full min-w-56 bg-background text-base text-foreground data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" className="max-h-80">
              <SelectItem value="all branches">All branches</SelectItem>
              {branches.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start">
        <RadioGroup
          id={`${id}-list`}
          value={selected}
          onValueChange={onSelect}
          aria-labelledby={`${id}-label`}
          className={`run-list ${expanded ? 'run-list-expanded' : ''}`}
        >
          {shown.map((run) => (
            <label key={run.id} htmlFor={`${id}-${run.id}`} className="run-option">
              <RadioGroupItem id={`${id}-${run.id}`} value={run.id} className="mt-1" />
              <span className="grid min-w-0 flex-1 gap-0.5 text-sm">
                <span className="flex justify-between gap-4 text-base font-bold">
                  {run.name}
                  <StatusLabel status={run.failed ? 'failed' : 'passed'} />
                </span>
                <span className="wrap-anywhere">
                  <code>{run.branch}</code> at <code>{run.commit}</code>
                </span>
                <span className="text-muted-foreground">
                  {formatDateTime(run.startedAt)} ·{' '}
                  {countLabel(run.passed + run.failed + run.skipped, 'result')}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
        {matching.length > newestRuns ? (
          <Button
            variant="outline"
            aria-expanded={expanded}
            aria-controls={`${id}-list`}
            onClick={() => setExpanded(!expanded)}
            className="h-11 bg-background text-base text-foreground md:mt-1"
          >
            {expanded ? 'Show fewer' : `Show all ${matching.length}`}
            {expanded ? (
              <ChevronUpIcon aria-hidden="true" />
            ) : (
              <ChevronDownIcon aria-hidden="true" />
            )}
          </Button>
        ) : null}
      </div>
    </>
  );
}

/**
 * One test, opening to show its code, why it failed and its result in each project. Its mark is
 * the status filtered by, if any, else its overall status.
 */
function TestRow({
  test,
  run,
  shown,
}: {
  test: TestCase;
  run: TestRun;
  shown: TestFilter['status'];
}) {
  const results = resultsFor(run, test);
  // These run once, against the IVR, so there are no browsers to tell apart.
  const telephony = isTelephony(test);
  // One is enough: a test mostly fails the same way everywhere, and the table says where it did.
  const error = results.find((result) => result.error)?.error;
  const where = failedOn(results);
  return (
    <AccordionItem value={test.id} asChild>
      <li>
        <AccordionTrigger className="group text-base hover:no-underline">
          <StatusLabel status={shown === 'all' ? overallStatus(results) : shown} compact />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-semibold group-hover:underline">{test.title}</span>
            <span className="font-mono text-xs font-normal wrap-anywhere text-muted-foreground">
              {[test.describe, `${test.file}:${test.line}`].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="hidden max-w-88 flex-wrap justify-end gap-1 md:flex" aria-hidden="true">
            {(telephony ? [] : results).map((result) => (
              <Badge
                key={result.project}
                variant="outline"
                className={result.status === 'failed' ? 'border-destructive text-destructive' : ''}
              >
                {statusMarks[result.status]} {projectLabel(result.project)}
              </Badge>
            ))}
          </span>
        </AccordionTrigger>
        <AccordionContent className="grid grid-cols-[minmax(0,1fr)] gap-4 pl-1 md:pl-7">
          <div>
            <h4 className="mt-0 mb-1.5">{telephony ? 'pytest' : 'Playwright'} code</h4>
            <TestCode test={test} run={run}>
              {error ? (
                <>
                  <h4 className="mt-4 mb-1.5">Why it failed{where ? ` on ${where}` : ''}</h4>
                  <pre className="failure">{readableError(error)}</pre>
                </>
              ) : null}
            </TestCode>
          </div>
          {telephony ? (
            <p className="m-0 text-sm text-muted-foreground">
              {results.map(({ status, durationMs }) => (
                <span key={status}>
                  {statusWords[status]} in {formatDuration(durationMs)}
                </span>
              ))}
            </p>
          ) : (
            <Table className="max-w-md" aria-label={`Results of ${test.title}`}>
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((result) => (
                  <TableRow key={result.project}>
                    <TableHead scope="row">{projectLabel(result.project)}</TableHead>
                    <TableCell>
                      <StatusLabel status={result.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDuration(result.durationMs)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </AccordionContent>
      </li>
    </AccordionItem>
  );
}

/** Sits below the list and reports when the visitor has scrolled close to it. */
function MoreBelow({ onVisible }: { onVisible: () => void }) {
  const { ref } = useInView({
    rootMargin: '600px 0px',
    onChange: (visible) => {
      if (visible) onVisible();
    },
  });
  return (
    <p ref={ref} className="text-muted-foreground">
      Loading more tests…
    </p>
  );
}

/** A run's verdict, commit and totals per browser project. */
function RunSummary({ run }: { run: TestRun }) {
  const { overall, byProject } = countRun(run);
  const status: ResultStatus = overall.failed > 0 ? 'failed' : 'passed';
  return (
    <div className="run-card">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <p className={`run-verdict result-${status}`}>
          <span aria-hidden="true">{statusMarks[status]} </span>
          {status === 'failed' ? `${overall.failed} failed` : `All ${overall.passed} passed`}
        </p>
        <p className="m-0 text-sm text-muted-foreground">
          <code>{run.branch}</code> at <code>{run.report.commit}</code> ·{' '}
          {formatDuration(run.report.durationMs)} · {countLabel(overall.total, 'result')} from{' '}
          {countLabel(run.report.tests.length, 'test')}
          {run.url ? (
            <>
              {' · '}
              <RunLink url={run.url}>{run.name} on GitHub</RunLink>
            </>
          ) : null}
        </p>
      </div>
      <Table aria-label="Results by browser project">
        <TableHeader>
          <TableRow>
            <TableHead>Project</TableHead>
            <TableHead className="text-right">Passed</TableHead>
            <TableHead className="text-right">Failed</TableHead>
            <TableHead className="text-right">Skipped</TableHead>
            <TableCell className="hidden w-2/5 md:table-cell" aria-hidden="true" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {run.report.projects.map((project) => {
            const row = byProject.get(project);
            if (!row || row.total === 0) return null;
            const share = (count: number) => ({ width: `${(count / row.total) * 100}%` });
            return (
              <TableRow key={project}>
                <TableHead scope="row">{projectLabel(project)}</TableHead>
                <TableCell className="text-right tabular-nums">{row.passed}</TableCell>
                <TableCell
                  className={`text-right tabular-nums ${row.failed ? 'font-bold text-destructive' : ''}`}
                >
                  {row.failed}
                </TableCell>
                <TableCell className="text-right tabular-nums">{row.skipped}</TableCell>
                <TableCell className="hidden pl-4 md:table-cell" aria-hidden="true">
                  <span className="flex h-2 overflow-hidden rounded-full bg-border">
                    <span className="bg-primary" style={share(row.passed)} />
                    <span className="bg-destructive" style={share(row.failed)} />
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** What shows in place of a run's results: that they are loading, or why there are none. */
function NoResults({ run, failed }: { run: HistoryEntry; failed: boolean }) {
  const link = run.url ? <RunLink url={run.url}>{run.name} on GitHub</RunLink> : null;
  if (run.detailed && !failed) {
    return <LoadingOver label="Loading the results…" className="run-card min-h-96" />;
  }
  return (
    <div className="run-card">
      <p className="m-0 font-semibold">
        {run.passed} passed, {run.failed} failed, {run.skipped} skipped in{' '}
        {formatDuration(run.durationMs)}
      </p>
      <p className="mt-2 mb-0 text-muted-foreground">
        {run.detailed
          ? 'The results of each test did not load. Try again in a minute.'
          : 'This run kept only its totals, not the result of each test.'}{' '}
        {link}
      </p>
    </div>
  );
}

/**
 * Browses test runs: pick a run, see totals per browser project, then filter and search the
 * tests and open one to see its code, its result in each project and why it failed.
 * Opens on the first loaded run, else the newest, and fetches runs when they are picked.
 */
export function TestRunBrowser({
  history,
  loaded,
  failed,
}: {
  /** Every run that has test results, newest first, or null until they have loaded. */
  history: readonly HistoryEntry[] | null;
  /** The runs whose results the page already has. */
  loaded: readonly TestRun[];
  /** Whether the runs did not load. */
  failed: boolean;
}) {
  const newest = loaded[0] ?? history?.find(({ detailed }) => detailed);
  const [runId, setRunId] = useState(newest?.id ?? '');
  const entry = history?.find(({ id }) => id === runId);
  const here = loaded.find(({ id }) => id === runId);
  const { data, error } = useRunProgress(here || !entry?.detailed ? null : runId);
  const run = here ?? data?.run;
  return (
    <section className="run-browser" aria-labelledby="browser-title">
      <h2 id="browser-title">Browse a CI run</h2>
      <p className="run-note">
        Every run that ran tests, on every branch, newest first, and the runs visitors started. Each
        test&apos;s code is shown as it was then.
      </p>
      {history ? (
        <RunPicker history={history} selected={runId} onSelect={setRunId} />
      ) : failed ? (
        <p role="status">The runs did not load. Trying again.</p>
      ) : run ? null : (
        <LoadingOver label="Loading the runs…" className="run-card min-h-144" />
      )}
      {run ? (
        // A new key per run, so each starts with its own filters and every test closed.
        <RunResults key={run.id} run={run} />
      ) : entry ? (
        <NoResults run={entry} failed={Boolean(error)} />
      ) : null}
    </section>
  );
}

/** One run's totals and its tests, with filters. */
function RunResults({ run }: { run: TestRun }) {
  const id = useId();
  const [filter, setFilter] = useState<TestFilter>({ status: 'all', project: 'all', query: '' });
  const [limit, setLimit] = useState(pageSize);
  const searchRef = useRef<HTMLInputElement>(null);

  // Words typed before React took over the page are in the box but never fired onChange.
  useEffect(() => {
    const typed = searchRef.current?.value;
    if (typed) setFilter((current) => ({ ...current, query: typed }));
  }, []);

  const tests = useMemo(() => filterTests(run, filter), [run, filter]);

  const matching = tests
    .flatMap((test) => resultsFor(run, test))
    .filter(({ project, status }) => {
      const inProject = filter.project === 'all' || project === filter.project;
      return inProject && status === filter.status;
    }).length;

  const update = (change: Partial<TestFilter>) => {
    setFilter((current) => ({ ...current, ...change }));
    setLimit(pageSize);
  };

  return (
    <>
      <RunSummary run={run} />

      <div
        className="mt-10 flex flex-wrap items-end gap-x-6 gap-y-4"
        role="search"
        aria-label="Filter tests"
      >
        <div className="grid gap-1.5">
          <span id={`${id}-status`} className="text-sm font-semibold">
            Show
          </span>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-labelledby={`${id}-status`}
            value={filter.status}
            // Pressing the active choice again would clear it; keep one always on.
            onValueChange={(status) => {
              if (status) update({ status: status as TestFilter['status'] });
            }}
          >
            {(['all', 'failed', 'passed', 'skipped'] as const).map((status) => (
              <ToggleGroupItem
                key={status}
                value={status}
                className="h-11 bg-background text-foreground"
              >
                {status === 'all' ? 'All' : statusWords[status]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-project`} className="text-sm font-semibold">
            Project
          </label>
          <Select value={filter.project} onValueChange={(project) => update({ project })}>
            <SelectTrigger
              id={`${id}-project`}
              className="min-w-40 bg-background text-base text-foreground data-[size=default]:h-11"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">All projects</SelectItem>
              {run.report.projects.map((project) => (
                <SelectItem key={project} value={project}>
                  {projectLabel(project)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 flex-1 basis-56 gap-1.5 sm:max-w-sm">
          <label htmlFor={`${id}-query`} className="text-sm font-semibold">
            Search tests
          </label>
          <Input
            ref={searchRef}
            id={`${id}-query`}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="contact, @smoke, header…"
            value={filter.query}
            onChange={(event) => update({ query: event.target.value })}
            className="h-11 bg-background text-foreground"
          />
        </div>
      </div>

      <p className="mt-4 mb-2 text-sm text-muted-foreground">
        <span role="status">
          {tests.length === 1 ? '1 test matches' : `${tests.length} tests match`}
          {filter.status === 'all'
            ? ''
            : `, with ${countLabel(matching, `${filter.status} result`)}`}
          .
        </span>{' '}
        Open a test to see its code.
      </p>

      {tests.length > 0 ? (
        <Accordion type="multiple" asChild>
          <ul aria-label="Tests" className="mt-0 mb-4 list-none border-y p-0">
            {tests.slice(0, limit).map((test) => (
              <TestRow key={test.id} test={test} run={run} shown={filter.status} />
            ))}
          </ul>
        </Accordion>
      ) : (
        <p className="py-6 text-muted-foreground">
          No tests match. Try another project or fewer words.
        </p>
      )}

      {tests.length > limit ? (
        // A new key per page, so a sentinel still in view after loading asks for the next one.
        <MoreBelow key={limit} onVisible={() => setLimit((current) => current + pageSize)} />
      ) : null}
    </>
  );
}
