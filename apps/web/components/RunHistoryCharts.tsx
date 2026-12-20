'use client';

/**
 * The two charts of the run history, drawn with Recharts through shadcn/ui's chart parts.
 *
 * @packageDocumentation
 */

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  formatDateTime,
  formatDay,
  formatDuration,
  type HistoryEntry,
} from '@/lib/test-runs/model';

const config = {
  passed: { label: 'Passed', color: 'var(--signal)' },
  skipped: { label: 'Skipped', color: 'var(--muted)' },
  failed: { label: 'Failed', color: 'var(--danger)' },
  durationMs: { label: 'Total time', color: 'var(--provisional)' },
} satisfies ChartConfig;

const margin = { top: 20, right: 12, bottom: 0, left: 0 };
const tooltipClass = 'bg-(--card)';
const tick = { fill: 'var(--muted)' };

/** Opens a run's page on GitHub in a new tab. A simulated run has no page. */
function openRun(run: HistoryEntry | undefined) {
  if (run?.url) window.open(run.url, '_blank', 'noopener');
}

/** An axis label: the run over its date. With `linked`, it is a link to the run on GitHub. */
function RunTick({
  run,
  x,
  y,
  linked,
}: {
  run: HistoryEntry | undefined;
  x: number;
  y: number;
  linked: boolean;
}) {
  if (!run) return null;
  const label = (
    <text x={x} y={y} textAnchor="middle" fill="var(--muted)">
      <tspan x={x} dy="0.7em" className={run.url && linked ? 'underline' : ''}>
        {`${run.name.replace('Your run', 'You').replace('Run ', '#')} `}
      </tspan>
      <tspan x={x} dy="1.3em">
        {formatDay(run.startedAt)}
      </tspan>
    </text>
  );
  if (!linked || !run.url) return label;
  return <a href={run.url}>{label}</a>;
}

/**
 * Results and run time per run, one chart each because they have different scales. Hovering a
 * run, or moving to it with the arrow keys, shows its numbers in both; selecting its bar, point
 * or number opens it on GitHub.
 */
export default function RunHistoryCharts({ history }: { history: readonly HistoryEntry[] }) {
  // Marks above a bar: failures too few to see among hundreds of passes, and the size of a
  // visitor's run, which is tiny beside a full one.
  const data = history.map((run) => ({
    ...run,
    mark: run.failed
      ? `✕\u00a0${run.failed}`
      : run.name.startsWith('Run ')
        ? ''
        : String(run.passed + run.skipped),
  }));
  const heading = (_: unknown, items: readonly { payload?: HistoryEntry }[]) => {
    const run = items[0]?.payload;
    return run ? `${run.name} · ${formatDateTime(run.startedAt)}` : null;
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

  return (
    <div className="mt-4 grid gap-6">
      <div>
        <h3 className="m-0 text-sm font-semibold">Results per run</h3>
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={data} margin={margin} syncId="run-history" title="Results per run">
            <CartesianGrid vertical={false} />
            {xAxis(true)}
            <YAxis width={44} tick={tick} tickLine={false} axisLine={false} />
            <ChartTooltip
              cursor={false}
              isAnimationActive={false}
              content={<ChartTooltipContent className={tooltipClass} labelFormatter={heading} />}
            />
            <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
            {(['passed', 'skipped', 'failed'] as const).map((status) => (
              <Bar
                key={status}
                dataKey={status}
                stackId="results"
                maxBarSize={24}
                minPointSize={status === 'passed' ? 3 : 0}
                fill={`var(--color-${status})`}
                isAnimationActive={false}
                className="cursor-pointer"
                onClick={({ payload }) => openRun(payload)}
              >
                {status === 'failed' ? (
                  <LabelList
                    dataKey="mark"
                    position="top"
                    className="fill-foreground font-semibold"
                  />
                ) : null}
              </Bar>
            ))}
          </BarChart>
        </ChartContainer>
      </div>
      <div>
        <h3 className="m-0 text-sm font-semibold">Total time per run</h3>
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
              ticks={[0, 180_000, 360_000, 540_000]}
              domain={[0, (max: number) => Math.max(max, 600_000)]}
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
  );
}
