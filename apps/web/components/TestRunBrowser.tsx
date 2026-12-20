'use client';

/**
 * The test run browser on `/tests`.
 *
 * @packageDocumentation
 */

import dynamic from 'next/dynamic';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
import { countLabel } from '@/lib/test-runs/demo-run';
import {
  countRun,
  filterTests,
  formatDuration,
  overallStatus,
  projectLabel,
  resultsFor,
  runName,
  type ResultStatus,
  type RunFile,
  type TestCase,
  type TestFilter,
  type TestRun,
} from '@/lib/test-runs/model';

const TestCode = dynamic(() => import('./TestCode'), {
  loading: () => <p className="text-muted-foreground">Loading the code…</p>,
});

/** How many tests the list shows before "Show more". */
export const pageSize = 20;

const statusWords: Record<ResultStatus, string> = {
  passed: 'Passed',
  failed: 'Failed',
  skipped: 'Skipped',
};

const statusMarks: Record<ResultStatus, string> = { passed: '✓', failed: '✕', skipped: '–' };

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  // One fixed zone, so the server and the browser render the same text.
  timeZone: 'UTC',
});

/** A status shown as a mark and a word, never by color alone. */
function StatusLabel({ status, compact = false }: { status: ResultStatus; compact?: boolean }) {
  return (
    <span className={`result result-${status}`}>
      <span aria-hidden="true">{statusMarks[status]}</span>
      {compact ? <span className="sr-only">{statusWords[status]}</span> : statusWords[status]}
    </span>
  );
}

/** Lets a visitor pick one of the runs. */
function RunPicker({
  file,
  selected,
  onSelect,
}: {
  file: RunFile;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const id = useId();
  return (
    <>
      <p id={`${id}-label`} className="mb-1.5 font-semibold">
        Run
      </p>
      <RadioGroup
        value={selected}
        onValueChange={onSelect}
        aria-labelledby={`${id}-label`}
        className="mb-6 grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4"
      >
        {file.runs.map((run) => (
          <label key={run.id} htmlFor={`${id}-${run.id}`} className="run-option">
            <RadioGroupItem id={`${id}-${run.id}`} value={run.id} className="mt-1" />
            <span className="grid min-w-0 flex-1 gap-0.5 text-sm">
              <span className="flex justify-between gap-4 text-base font-bold">
                {runName(run)}
                <StatusLabel status={countRun(file, run).overall.failed ? 'failed' : 'passed'} />
              </span>
              <span className="wrap-anywhere">
                <code>{run.branch}</code> at <code>{run.commit}</code>
              </span>
              <span className="text-muted-foreground">
                {dateFormat.format(new Date(run.startedAt))} UTC
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </>
  );
}

/** One test, opening to show why it failed, its code and its result in each project. */
function TestRow({ test, run }: { test: TestCase; run: TestRun }) {
  const results = resultsFor(run, test);
  return (
    <AccordionItem value={test.id} asChild>
      <li>
        <AccordionTrigger className="group text-base hover:no-underline">
          <StatusLabel status={overallStatus(results)} compact />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-semibold group-hover:underline">{test.title}</span>
            <span className="font-mono text-xs font-normal wrap-anywhere text-muted-foreground">
              {test.describe} · {test.file}:{test.line}
            </span>
          </span>
          <span className="hidden max-w-88 flex-wrap justify-end gap-1 md:flex" aria-hidden="true">
            {results.map((result) => (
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
          {results
            .filter((result) => result.error)
            .map((result) => (
              <div key={result.project}>
                <h4 className="mt-0 mb-1.5">Why it failed in {projectLabel(result.project)}</h4>
                <pre className="failure">{result.error}</pre>
              </div>
            ))}
          <div>
            <h4 className="mt-0 mb-1.5">Playwright code</h4>
            <TestCode test={test} />
          </div>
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
        </AccordionContent>
      </li>
    </AccordionItem>
  );
}

/** A run's verdict, commit and totals per browser project. */
function RunSummary({ file, run }: { file: RunFile; run: TestRun }) {
  const { overall, byProject } = countRun(file, run);
  const status: ResultStatus = overall.failed > 0 ? 'failed' : 'passed';
  return (
    <div className="run-card">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <p className={`run-verdict result-${status}`}>
          <span aria-hidden="true">{statusMarks[status]} </span>
          {status === 'failed' ? `${overall.failed} failed` : `All ${overall.passed} passed`}
        </p>
        <p className="m-0 text-sm text-muted-foreground">
          {run.message}
          <br />
          <code>{run.branch}</code> at <code>{run.commit}</code> · {formatDuration(run.durationMs)}{' '}
          · {countLabel(overall.total, 'result')} from{' '}
          {countLabel(Object.keys(run.results).length, 'test')}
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
          {file.projects.map((project) => {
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

/**
 * Browses test runs: pick a run, see totals per browser project, then filter and search the
 * tests and open one to see its Playwright code, its result in each project and why it failed.
 * Opens on the first run in `file`.
 */
export function TestRunBrowser({ file }: { file: RunFile }) {
  const id = useId();
  const [runId, setRunId] = useState(file.runs[0]?.id ?? '');
  const [filter, setFilter] = useState<TestFilter>({ status: 'all', project: 'all', query: '' });
  const [limit, setLimit] = useState(pageSize);
  const searchRef = useRef<HTMLInputElement>(null);

  // Words typed before React took over the page are in the box but never fired onChange.
  useEffect(() => {
    const typed = searchRef.current?.value;
    if (typed) setFilter((current) => ({ ...current, query: typed }));
  }, []);

  const run = file.runs.find((candidate) => candidate.id === runId) ?? file.runs[0];
  const tests = useMemo(() => (run ? filterTests(file, run, filter) : []), [file, run, filter]);

  if (!run) return <p>No runs are published yet.</p>;

  const update = (change: Partial<TestFilter>) => {
    setFilter((current) => ({ ...current, ...change }));
    setLimit(pageSize);
  };
  const failed = file.tests
    .filter((test) => overallStatus(resultsFor(run, test)) === 'failed')
    .map((test) => test.id);

  return (
    <section className="run-browser" aria-labelledby="browser-title">
      <h2 id="browser-title">Browse a CI run</h2>
      <p className="run-note">
        <Badge variant="outline" className="demo-badge">
          Sample data
        </Badge>{' '}
        The real test list and code, with made-up timings and two planted failures. Runs you start
        above are added here until you reload the page.
      </p>

      <RunPicker
        file={file}
        selected={run.id}
        onSelect={(next) => {
          setRunId(next);
          setLimit(pageSize);
        }}
      />
      <RunSummary file={file} run={run} />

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
              {file.projects.map((project) => (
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
          {tests.length === 1 ? '1 test matches.' : `${tests.length} tests match.`}
        </span>{' '}
        Open a test to see its code.
      </p>

      {tests.length > 0 ? (
        // A new key per run, so each run starts with its own failures open.
        <Accordion key={run.id} type="multiple" defaultValue={failed} asChild>
          <ul aria-label="Tests" className="mt-0 mb-4 list-none border-y p-0">
            {tests.slice(0, limit).map((test) => (
              <TestRow key={test.id} test={test} run={run} />
            ))}
          </ul>
        </Accordion>
      ) : (
        <p className="py-6 text-muted-foreground">
          No tests match. Try another project or fewer words.
        </p>
      )}

      {tests.length > limit ? (
        <Button
          variant="outline"
          className="h-11 text-foreground"
          onClick={() => setLimit((current) => current + pageSize)}
        >
          Show {Math.min(pageSize, tests.length - limit)} more
        </Button>
      ) : null}
    </section>
  );
}
