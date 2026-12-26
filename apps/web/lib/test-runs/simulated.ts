/**
 * Stands in for GitHub Actions on local servers and in tests: a run takes a few seconds and
 * replays results from the newest full run saved in the repo. The page labels it as simulated.
 *
 * @packageDocumentation
 */

import type { TestRunsBackend } from './backend';
import { testedBranch, type FullRun } from './model';
import { savedNewest, savedRun, savedRuns } from './saved';
import type { Plan } from './selection';

/** The steps a simulated run goes through, named as in `visitor-tests.yml`. */
const stepNames = ['Install packages', 'Build the site', 'Run the tests', 'Upload the results'];

/** How long each step takes. */
export const simulatedStepMs = 1000;

/** The saved run, cut down to what was picked. */
function replay(id: string, plan: Plan, startedAt: number): FullRun {
  const { report } = savedNewest;
  const results: FullRun['report']['results'] = {};
  let durationMs = 0;
  for (const test of plan.tests) {
    const picked = Object.entries(report.results[test.id] ?? {}).filter(([project]) =>
      plan.projects.includes(project),
    );
    results[test.id] = Object.fromEntries(picked);
    for (const [, [, ms]] of picked) durationMs += ms;
  }
  return {
    id,
    name: 'Simulated run',
    branch: testedBranch,
    report: {
      ...report,
      startedAt: new Date(startedAt).toISOString(),
      durationMs,
      projects: plan.projects,
      tests: plan.tests,
      results,
    },
  };
}

/** A backend that simulates runs. Any number can go at once, so tests can run in parallel. */
export function simulatedBackend(): TestRunsBackend {
  const started = new Map<string, { plan: Plan; at: number }>();
  return {
    mode: 'simulated',
    branch: testedBranch,
    waitSeconds: 10,
    latest: () => savedNewest,
    list: () => Promise.resolve({ ...savedRuns, live: savedNewest }),
    start(plan) {
      const id = `simulated-${started.size + 1}`;
      started.set(id, { plan, at: Date.now() });
      return Promise.resolve({ status: 'started', id });
    },
    progress(id) {
      const saved = savedRun(id);
      if (saved) return Promise.resolve({ status: 'done', steps: [], run: saved });
      const run = started.get(id);
      if (!run) return Promise.resolve(null);
      const current = Math.floor((Date.now() - run.at) / simulatedStepMs);
      const done = current >= stepNames.length;
      return Promise.resolve({
        status: done ? 'done' : 'running',
        steps: stepNames.map((name, index) => ({
          name,
          state: index < current ? 'passed' : index === current ? 'running' : 'waiting',
        })),
        ...(done
          ? {
              endedAt: new Date(run.at + stepNames.length * simulatedStepMs).toISOString(),
              run: replay(id, run.plan, run.at),
            }
          : {}),
      });
    },
  };
}
