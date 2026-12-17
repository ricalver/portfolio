'use client';

/**
 * The CI test run browser on `/tests`.
 *
 * @packageDocumentation
 */

import { useId, useMemo, useState } from 'react';
import {
  countRun,
  filterTests,
  formatDuration,
  overallStatus,
  projectLabel,
  resultsFor,
  type ResultStatus,
  type RunFile,
  type TestCase,
  type TestFilter,
  type TestRun,
} from '@/lib/test-runs/model';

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
      <span className="result-mark" aria-hidden="true">
        {statusMarks[status]}
      </span>
      {compact ? (
        <span className="visually-hidden">{statusWords[status]}</span>
      ) : (
        statusWords[status]
      )}
    </span>
  );
}

/** Lets a visitor pick one of the published runs. */
function RunPicker({
  runs,
  file,
  selected,
  onSelect,
}: {
  runs: readonly TestRun[];
  file: RunFile;
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <fieldset className="run-picker">
      <legend>Run</legend>
      {runs.map((run) => {
        const { overall } = countRun(file, run);
        const status: ResultStatus = overall.failed > 0 ? 'failed' : 'passed';
        return (
          <label key={run.id} className="run-option">
            <input
              type="radio"
              name="run"
              value={run.id}
              checked={run.id === selected}
              onChange={() => onSelect(run.id)}
            />
            <span className="run-option-body">
              <span className="run-option-head">
                <span className="run-option-id">Run {run.id}</span>
                <StatusLabel status={status} />
              </span>
              <span className="run-option-branch">
                <code>{run.branch}</code> at <code>{run.commit}</code>
              </span>
              <span className="run-option-date">
                {dateFormat.format(new Date(run.startedAt))} UTC
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** One row of the test list, opening to show each project's result. */
function TestRow({ test, run }: { test: TestCase; run: TestRun }) {
  const results = resultsFor(run, test);
  const status = overallStatus(results);
  return (
    <li className={`test-row test-row-${status}`}>
      <details open={status === 'failed'}>
        <summary>
          <StatusLabel status={status} compact />
          <span className="test-name">
            <span className="test-title">{test.title}</span>
            <span className="test-where">
              {test.describe} · {test.file}:{test.line}
            </span>
          </span>
          <span className="test-chips" aria-hidden="true">
            {results.map((result) => (
              <span key={result.project} className={`chip chip-${result.status}`}>
                {statusMarks[result.status]} {projectLabel(result.project)}
              </span>
            ))}
          </span>
        </summary>
        <table className="result-table">
          <caption className="visually-hidden">Results for {test.title}</caption>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Result</th>
              <th scope="col" className="num">
                Time
              </th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.project}>
                <th scope="row">{projectLabel(result.project)}</th>
                <td>
                  <StatusLabel status={result.status} />
                </td>
                <td className="num tabular">{formatDuration(result.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {results
          .filter((result) => result.error)
          .map((result) => (
            <div key={result.project} className="failure">
              <h4>Why it failed in {projectLabel(result.project)}</h4>
              <pre>{result.error}</pre>
              <p className="failure-artifacts">
                The suite keeps a trace, a video and a screenshot of every failure. Once CI
                publishes them, they open here in the Playwright trace viewer.
              </p>
            </div>
          ))}
      </details>
    </li>
  );
}

/**
 * Browses published Playwright runs: pick a run, see totals per browser project, then filter
 * and search the tests and open one to see its result in each project and why it failed.
 */
export function TestRunBrowser({ file }: { file: RunFile }) {
  const ids = useId();
  const [runId, setRunId] = useState(file.runs[0]?.id ?? '');
  const [filter, setFilter] = useState<TestFilter>({ status: 'all', project: 'all', query: '' });
  const [limit, setLimit] = useState(pageSize);

  const run = file.runs.find((candidate) => candidate.id === runId) ?? file.runs[0];
  const counts = useMemo(() => (run ? countRun(file, run) : null), [file, run]);
  const tests = useMemo(() => (run ? filterTests(file, run, filter) : []), [file, run, filter]);

  if (!run || !counts) return <p>No runs are published yet.</p>;

  const runStatus: ResultStatus = counts.overall.failed > 0 ? 'failed' : 'passed';
  const update = (change: Partial<TestFilter>) => {
    setFilter((current) => ({ ...current, ...change }));
    setLimit(pageSize);
  };

  return (
    <section className="run-browser" aria-labelledby="browser-title">
      <h2 id="browser-title">Browse a CI run</h2>
      <p className="smoke-note">
        <span className="demo-badge">Sample data</span> The real test list with made-up timings and
        two planted failures. Once CI publishes its reports, this shows the latest real runs.
      </p>

      <RunPicker
        runs={file.runs}
        file={file}
        selected={run.id}
        onSelect={(id) => {
          setRunId(id);
          setLimit(pageSize);
        }}
      />

      <div className="run-card run-summary">
        <div className="run-summary-head">
          <p className={`run-verdict result-${runStatus}`}>
            <span className="result-mark" aria-hidden="true">
              {statusMarks[runStatus]}
            </span>
            {runStatus === 'failed'
              ? `${counts.overall.failed} failed`
              : `All ${counts.overall.passed} passed`}
          </p>
          <p className="run-meta">
            {run.message}
            <br />
            <code>{run.branch}</code> at <code>{run.commit}</code> ·{' '}
            {formatDuration(run.durationMs)} · {counts.overall.total} results from{' '}
            {file.tests.length} tests
          </p>
        </div>

        <table className="project-table">
          <caption>Results by browser project</caption>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col" className="num">
                Passed
              </th>
              <th scope="col" className="num">
                Failed
              </th>
              <th scope="col" className="num">
                Skipped
              </th>
              <th scope="col">
                <span className="visually-hidden">Share passed</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {file.projects.map((project) => {
              const row = counts.byProject.get(project);
              if (!row || row.total === 0) return null;
              return (
                <tr key={project}>
                  <th scope="row">{projectLabel(project)}</th>
                  <td className="num tabular">{row.passed}</td>
                  <td className={`num tabular${row.failed ? ' has-failures' : ''}`}>
                    {row.failed}
                  </td>
                  <td className="num tabular">{row.skipped}</td>
                  <td className="bar-cell" aria-hidden="true">
                    <span className="bar">
                      <span
                        className="bar-passed"
                        style={{ width: `${(row.passed / row.total) * 100}%` }}
                      />
                      <span
                        className="bar-failed"
                        style={{ width: `${(row.failed / row.total) * 100}%` }}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="test-filters" role="search" aria-label="Filter tests">
        <fieldset className="status-filter">
          <legend>Show</legend>
          {(['all', 'failed', 'passed', 'skipped'] as const).map((status) => (
            <label key={status}>
              <input
                type="radio"
                name="status"
                value={status}
                checked={filter.status === status}
                onChange={() => update({ status })}
              />
              {status === 'all' ? 'All' : statusWords[status]}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor={`${ids}-project`}>Project</label>
          <select
            id={`${ids}-project`}
            value={filter.project}
            onChange={(event) => update({ project: event.target.value })}
          >
            <option value="all">All projects</option>
            {file.projects.map((project) => (
              <option key={project} value={project}>
                {projectLabel(project)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${ids}-query`}>Search tests</label>
          <input
            id={`${ids}-query`}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="contact, @smoke, header…"
            value={filter.query}
            onChange={(event) => update({ query: event.target.value })}
          />
        </div>
      </div>

      <p className="test-count" role="status" aria-live="polite">
        {tests.length === 1 ? '1 test matches.' : `${tests.length} tests match.`}
      </p>

      {tests.length > 0 ? (
        <ul className="test-list" aria-label="Tests">
          {tests.slice(0, limit).map((test) => (
            <TestRow key={test.id} test={test} run={run} />
          ))}
        </ul>
      ) : (
        <p className="test-empty">No tests match. Try another project or fewer words.</p>
      )}

      {tests.length > limit ? (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setLimit((current) => current + pageSize)}
        >
          Show {Math.min(pageSize, tests.length - limit)} more
        </button>
      ) : null}
    </section>
  );
}
