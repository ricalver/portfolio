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

/**
 * Results and run time per run, one chart each because they have different scales. Hovering a
 * run, or moving to it with the arrow keys, shows its numbers in both.
 */
export default function RunHistoryCharts({ history }: { history: readonly HistoryEntry[] }) {
  const data = [...history];
  const day = (id: string) => formatDay(data.find((run) => run.id === id)?.startedAt ?? '');
  const heading = (_: unknown, items: readonly { payload?: HistoryEntry }[]) => {
    const run = items[0]?.payload;
    return run ? `Run ${run.id} · ${formatDateTime(run.startedAt)}` : null;
  };
  const xAxis = (
    <XAxis
      dataKey="id"
      scale="band"
      tick={tick}
      tickFormatter={day}
      tickLine={false}
      tickMargin={8}
      minTickGap={12}
    />
  );

  return (
    <div className="mt-4 grid gap-6">
      <div>
        <h3 className="m-0 text-sm font-semibold">Results per run</h3>
        <ChartContainer config={config} className="aspect-auto h-60 w-full">
          <BarChart data={data} margin={margin} syncId="run-history" title="Results per run">
            <CartesianGrid vertical={false} />
            {xAxis}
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
                fill={`var(--color-${status})`}
                isAnimationActive={false}
              >
                {/* A few failures among hundreds of passes are too thin to see, so name them. */}
                {status === 'failed' ? (
                  <LabelList
                    dataKey="failed"
                    position="top"
                    className="fill-foreground font-semibold"
                    formatter={(failed) => (failed ? `✕\u00a0${failed}` : '')}
                  />
                ) : null}
              </Bar>
            ))}
          </BarChart>
        </ChartContainer>
      </div>
      <div>
        <h3 className="m-0 text-sm font-semibold">Total time per run</h3>
        <ChartContainer config={config} className="aspect-auto h-40 w-full">
          <LineChart data={data} margin={margin} syncId="run-history" title="Total time per run">
            <CartesianGrid vertical={false} />
            {xAxis}
            <YAxis
              width={44}
              tick={tick}
              tickLine={false}
              axisLine={false}
              tickFormatter={(ms: number) => `${ms / 60_000} min`}
              ticks={[0, 120_000, 240_000, 360_000, 480_000]}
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
              isAnimationActive={false}
            />
          </LineChart>
        </ChartContainer>
      </div>
    </div>
  );
}
