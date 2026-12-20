/**
 * Unit tests for the simulated run: what a selection plays back and the run it leaves behind.
 *
 * @packageDocumentation
 */

import {
  demoPlaybackMs,
  demoRun,
  demoSteps,
  pickedResults,
  smokeSelection,
  type DemoSelection,
} from './demo-run';
import { countRun, filterTests, runFileSchema } from './model';
import { sampleRuns } from './sample';
import sources from './sample-sources.json';

const everything: DemoSelection = {
  testIds: new Set(sampleRuns.tests.map((test) => test.id)),
  projects: new Set(sampleRuns.projects),
};
const apiTests = new Set(
  sampleRuns.tests.filter((test) => test.projects.includes('api')).map((test) => test.id),
);

describe('demo run', () => {
  it('starts with the @smoke tests in Chromium', () => {
    const picked = pickedResults(sampleRuns, smokeSelection(sampleRuns));
    expect(picked.length).toBeGreaterThan(0);
    for (const { test, result } of picked) {
      expect(test.tags).toContain('@smoke');
      expect(result.project).toBe('chromium');
    }
  });

  it('plays one line per picked test in each picked browser', () => {
    const { testIds } = smokeSelection(sampleRuns);
    const projects = new Set(['firefox', 'webkit']);
    const lines = demoSteps(sampleRuns, { testIds, projects }).filter((s) => s.kind === 'test');
    expect(lines).toHaveLength(testIds.size * 2);
    expect(lines[0]?.text).toMatch(/^\[Firefox\]/);
    expect(lines.at(-1)?.text).toMatch(/^\[WebKit\]/);
  });

  it('speeds up a big run to fit the playback time', () => {
    const tests = demoSteps(sampleRuns, everything).filter((step) => step.kind === 'test');
    const playback = tests.reduce((sum, step) => sum + step.delayMs, 0);
    expect(playback).toBeCloseTo(demoPlaybackMs, 0);
  });

  it('picks nothing when the tests do not run in the picked browsers', () => {
    const picked = pickedResults(sampleRuns, { testIds: apiTests, projects: new Set(['webkit']) });
    expect(picked).toEqual([]);
  });

  it('installs no browser for API tests', () => {
    const steps = demoSteps(sampleRuns, { testIds: apiTests, projects: new Set(['api']) });
    expect(steps.some((step) => step.text.startsWith('Installing'))).toBe(false);
  });

  it('leaves a run the browser can show, holding only the picked tests', () => {
    const selection = smokeSelection(sampleRuns);
    const run = demoRun(sampleRuns, selection, { number: 1, startedAt: new Date(0) });
    const file = runFileSchema.parse({ ...sampleRuns, runs: [run, ...sampleRuns.runs] });

    expect(run.name).toBe('Your run 1');
    expect(countRun(file, run).overall.total).toBe(selection.testIds.size);
    const shown = filterTests(file, run, { status: 'all', project: 'all', query: '' });
    expect(new Set(shown.map((test) => test.id))).toEqual(selection.testIds);
  });
});

describe('sample sources', () => {
  it('has the code of every sample test', () => {
    const tests: Record<string, number> = sources.tests;
    for (const test of sampleRuns.tests) {
      expect(sources.blocks[tests[test.id] ?? -1], test.title).toMatch(/\btest\(/);
    }
  });
});
