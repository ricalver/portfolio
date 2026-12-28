'use client';

/**
 * The two charts of the run history, drawn with Recharts through shadcn/ui's chart parts.
 *
 * @packageDocumentation
 */

import { useEffect, useRef } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  conclusionLabel,
  formatDateTime,
  formatDay,
  formatDuration,
  hasResults,
  type HistoryEntry,
  timeTicks,
} from '@/lib/test-runs/model';

const config = {
  passed: { label: 'Passed', color: 'var(--signal)' },
  skipped: { label: 'Skipped', color: 'var(--muted)' },
  failed: { label: 'Failed', color: 'var(--danger)' },
  none: { label: 'No tests', color: 'var(--rule)' },
  durationMs: { label: 'Total time', color: 'var(--provisional)' },
} satisfies ChartConfig;

/** Bottom to top in each bar. */
const statuses = ['passed', 'skipped', 'failed', 'none'] as const;

const margin = { top: 20, right: 12, bottom: 0, left: 0 };
/** The least room each run gets, in pixels; past that, the charts scroll sideways. */
const barSpace = 16;
const tooltipClass = 'bg-(--card)';
const tick = { fill: 'var(--muted)' };

/** Why a run has no bar. */
const emptyLabel = ({ unread, conclusion }: Pick<HistoryEntry, 'unread' | 'conclusion'>) =>
  unread ? 'results not loaded yet' : `no tests, ${conclusionLabel(conclusion).toLowerCase()}`;

/** Opens a run's page on GitHub in a new tab. A simulated run has no page. */
function openRun(run: Pick<HistoryEntry, 'url'> | undefined) {
  if (run?.url) window.open(run.url, '_blank', 'noopener');
}

/** An axis label: the run over its date. With `linked`, it is a link to the run on GitHub. */
function RunTick({
  run,
  x,
  y,
  linked,
}: {
  run: Pick<HistoryEntry, 'name' | 'url' | 'startedAt'> | undefined;
  x: number;
  y: number;
  linked: boolean;
}) {
  if (!run) return null;
  const label = (
    <text x={x} y={y} textAnchor="middle" fill="var(--muted)">
      <tspan x={x} dy="0.7em" className={run.url && linked ? 'underline' : ''}>
        {`${run.name.replace('Your run', 'You').replace('Visitor run ', 'V').replace('Run ', '#')} `}
      </tspan>
      <tspan x={x} dy="1.3em">
        {formatDay(run.startedAt)}
      </tspan>
    </text>
  );
  if (!linked || !run.url) return label;
  return (
    <a href={run.url} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

/**
 * Results and run time per run, one chart each because they have different scales. Hovering a
 * run, or moving to it with the arrow keys, shows its numbers in both; selecting its bar, point
 * or number opens it on GitHub.
 */
export default function RunHistoryCharts({ history }: { history: readonly HistoryEntry[] }) {
  // Failures are too few to see among hundreds of passes, so they get a mark above the bar. Runs
  // that ran no tests have a stub of their own and a dash.
  const data = history.map((run) => ({
    ...run,
    durationMs: hasResults(run) ? run.durationMs : null,
    none: hasResults(run) ? 0 : 1,
    mark: run.failed ? `✕\u00a0${run.failed}` : '',
    dash: hasResults(run) ? '' : '–',
  }));
  const ticks = timeTicks(Math.max(0, ...data.map((run) => run.durationMs ?? 0)));
  type Point = (typeof data)[number];
  const stubOf = (run: Point | undefined) => (run?.none ? 'none' : 'passed');
  const heading = (_: unknown, items: readonly { payload?: Point }[]) => {
    const run = items[0]?.payload;
    if (!run) return null;
    const outcome = run.none === 0 ? '' : ` · ${emptyLabel(run)}`;
    return `${run.name} · ${run.branch} · ${formatDateTime(run.startedAt)}${outcome}`;
  };
  const xAxis = (linked: boolean) => (
    <XAxis
      dataKey="id"
      scale="band"
      height={44}
      tickLine={false}
      tickMargin={6}
      minTickGap={6}
      tickFormatter={() => 'Dec 00'}
      tick={({ x, y, payload }) => (
        <RunTick
          run={data.find((run) => run.id === payload.value)}
          x={Number(x)}
          y={Number(y)}
          linked={linked}
        />
      )}
    />
  );

  // Open on the newest runs when there are more than fit.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [history.length]);

  return (
    <div ref={scroller} className="mt-4 overflow-x-auto">
      <div className="grid gap-6" style={{ minWidth: `${history.length * barSpace + 56}px` }}>
        <div role="group" aria-label={`Results per run, ${history.length} runs`}>
          <h3 className="sticky left-0 m-0 w-fit text-sm font-semibold">Results per run</h3>
          {/* Not in the chart, where it would scroll out of view on a phone. */}
          <ul className="sticky left-0 mt-1 mb-0 flex w-fit list-none gap-4 p-0 text-xs">
            {statuses.map((status) => (
              <li key={status} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-[2px]"
                  style={{ background: config[status].color }}
                />
                {config[status].label}
              </li>
            ))}
          </ul>
          <ChartContainer config={config} className="aspect-auto h-64 w-full">
            <BarChart data={data} margin={margin} syncId="run-history" title="Results per run">
              <CartesianGrid vertical={false} />
              {xAxis(true)}
              <YAxis width={44} tick={tick} tickLine={false} axisLine={false} />
              <ChartTooltip
                cursor={false}
                isAnimationActive={false}
                content={({ active, payload, label }) => (
                  <ChartTooltipContent
                    active={active}
                    label={label}
                    // The heading already says why such a run has no numbers.
                    payload={payload.filter(({ dataKey }) => dataKey !== 'none')}
                    className={tooltipClass}
                    labelFormatter={heading}
                  />
                )}
              />
              {statuses.map((status) => (
                <Bar
                  key={status}
                  dataKey={status}
                  stackId="results"
                  maxBarSize={24}
                  // Tiny bars still show, and so do runs with no tests, but never both at once.
                  minPointSize={(_, index) => (status === stubOf(data[index]) ? 3 : 0)}
                  fill={`var(--color-${status})`}
                  isAnimationActive={false}
                  className="cursor-pointer"
                  onClick={({ payload }) => openRun(payload)}
                >
                  {status === 'failed' || status === 'none' ? (
                    <LabelList
                      dataKey={status === 'failed' ? 'mark' : 'dash'}
                      position="top"
                      fill="var(--ink)"
                      className="font-semibold"
                    />
                  ) : null}
                </Bar>
              ))}
            </BarChart>
          </ChartContainer>
        </div>
        <div role="group" aria-label={`Total time per run, ${history.length} runs`}>
          <h3 className="sticky left-0 m-0 w-fit text-sm font-semibold">Total time per run</h3>
          <ChartContainer config={config} className="aspect-auto h-44 w-full">
            <LineChart data={data} margin={margin} syncId="run-history" title="Total time per run">
              <CartesianGrid vertical={false} />
              {xAxis(false)}
              <YAxis
                width={44}
                tick={tick}
                tickLine={false}
                axisLine={false}
                tickFormatter={(ms: number) => `${ms / 60_000} min`}
                ticks={ticks}
                domain={[0, ticks.at(-1) ?? 0]}
              />
              <ChartTooltip
                isAnimationActive={false}
                content={
                  <ChartTooltipContent
                    className={tooltipClass}
                    labelFormatter={heading}
                    formatter={(ms) => `Total time: ${formatDuration(Number(ms))}`}
                  />
                }
              />
              <Line
                dataKey="durationMs"
                connectNulls
                stroke="var(--color-durationMs)"
                strokeWidth={2}
                dot={{ r: 4, fill: 'var(--color-durationMs)' }}
                activeDot={{
                  r: 6,
                  className: 'cursor-pointer',
                  onClick: (_: unknown, dot: unknown) =>
                    openRun((dot as { payload?: HistoryEntry }).payload),
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </div>
      </div>
    </div>
  );
}
