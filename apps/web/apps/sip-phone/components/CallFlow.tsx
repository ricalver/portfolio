'use client';

/**
 * A finished call drawn as a ladder: a lane for the browser and one for the bridge it called
 * through, and an arrow between them for each SIP message, labeled with the method or the
 * response. Pointing at an arrow lights up the request and the responses that go with it;
 * choosing one opens its headers, SDP and raw text below the ladder.
 *
 * Each arrow is a button in an ordered list, so the ladder reads and works from the keyboard as
 * a list of messages; the lanes and arrow lines are drawn with SVG and CSS around them.
 *
 * @packageDocumentation
 */

import { useId, useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { LoggedMessage } from '@/apps/sip-phone/core/call-history';
import { flowSteps, statusClass, type FlowStep } from '@/apps/sip-phone/core/sip-flow';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Props of {@link CallFlow}. */
export interface CallFlowProps {
  /** The call's cleaned SIP messages. */
  readonly log: readonly LoggedMessage[];
  /** The address called, without `sip:`, for the ladder's name. */
  readonly address: string;
  /** The words to use. */
  readonly labels: PhoneLabels;
}

/** The text color of an arrow: requests in blue, responses by their class. */
const tone = (step: FlowStep): string => {
  if (step.status === undefined) return 'text-[#8fd3ff]';
  const tones = {
    provisional: 'text-muted-foreground',
    success: 'text-[#9ee6b8]',
    redirect: 'text-[#ffd58a]',
    failure: 'text-[#ff9ba4]',
  } as const;
  return tones[statusClass(step.status)];
};

/** Seconds from the start of the call, as the ladder's margin shows them. */
const seconds = (at: number) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    at / 1000,
  );

/** One arrow line, pointing right (browser to bridge) or left. */
function Arrow({ right }: { readonly right: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="block h-2.5 w-full overflow-visible"
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
    >
      <line
        x1="0"
        y1="5"
        x2="100"
        y2="5"
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      <path d={right ? 'M100 5 L93 0.5 L93 9.5 Z' : 'M0 5 L7 0.5 L7 9.5 Z'} fill="currentColor" />
    </svg>
  );
}

/** The ladder of one finished call, with the chosen message's details under it. */
export function CallFlow({ log, address, labels }: CallFlowProps) {
  const steps = useMemo(() => flowSteps(log), [log]);
  const [pointed, setPointed] = useState<number | undefined>();
  const [chosen, setChosen] = useState<number | undefined>();
  const detailsId = useId();
  const lit = pointed ?? chosen;
  const litTransaction = lit === undefined ? undefined : steps[lit]?.transaction;
  const step = chosen === undefined ? undefined : steps[chosen];

  if (steps.length === 0)
    return <p className="m-0 text-sm text-muted-foreground">{labels.emptyLog}</p>;

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(styles.well, 'max-h-60 overflow-auto rounded-lg px-2 py-1.5')}
        // The ladder's lanes: a line down the middle of each end column.
        style={{
          backgroundImage:
            'linear-gradient(currentColor, currentColor), linear-gradient(currentColor, currentColor)',
          backgroundSize: '1px 100%, 1px 100%',
          backgroundPosition: 'calc(3rem + 2.5rem) 0, calc(100% - 2.5rem) 0',
          backgroundRepeat: 'no-repeat',
          backgroundOrigin: 'content-box',
          color: 'color-mix(in oklab, var(--color-muted-foreground) 45%, transparent)',
        }}
      >
        <div
          aria-hidden="true"
          className="sticky top-0 z-10 grid grid-cols-[3rem_5rem_1fr_5rem] [background:inherit] text-center text-[0.7rem] font-semibold text-foreground"
        >
          <span />
          <span>{labels.flowBrowser}</span>
          <span />
          <span>{labels.flowBridge}</span>
        </div>
        <ol aria-label={labels.flowOf.replace('{address}', address)} className="m-0 list-none p-0">
          {steps.map((item, index) => {
            const right = item.message.direction === 'sent';
            const related =
              lit === index ||
              (litTransaction !== undefined && item.transaction === litTransaction);
            return (
              <li key={index}>
                <button
                  type="button"
                  aria-pressed={chosen === index}
                  aria-controls={detailsId}
                  data-related={related ? 'true' : 'false'}
                  onPointerEnter={() => setPointed(index)}
                  onPointerLeave={() => setPointed(undefined)}
                  onFocus={() => setPointed(index)}
                  onBlur={() => setPointed(undefined)}
                  onClick={() => setChosen(chosen === index ? undefined : index)}
                  className={cn(
                    'grid w-full cursor-pointer grid-cols-[3rem_5rem_1fr_5rem] items-center rounded-md border-0 bg-transparent px-0 py-0.5 text-left font-mono text-[0.72rem] text-foreground',
                    'transition-[background-color] outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    related && 'bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)]',
                    chosen === index &&
                      'bg-[color-mix(in_oklab,var(--color-primary)_26%,transparent)]',
                  )}
                >
                  <span className="pr-1 text-right text-muted-foreground tabular-nums">
                    +{seconds(item.message.at)}
                    <span className="sr-only"> s, </span>
                  </span>
                  <span className={cn('col-span-3 flex flex-col px-[2.5rem]', tone(item))}>
                    <span className="truncate text-center font-semibold" translate="no">
                      {item.label}
                    </span>
                    <span className="sr-only">
                      , {right ? labels.flowToBridge : labels.flowToBrowser}
                    </span>
                    <Arrow right={right} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div id={detailsId} aria-live="polite">
        {step === undefined ? (
          <p className="m-0 text-xs text-muted-foreground">{labels.flowChoose}</p>
        ) : (
          <MessageDetails step={step} labels={labels} />
        )}
      </div>
    </div>
  );
}

/** The chosen message: its headers as a table, its SDP, and its raw text. */
function MessageDetails({
  step,
  labels,
}: {
  readonly step: FlowStep;
  readonly labels: PhoneLabels;
}) {
  const pre = cn(
    styles.well,
    'm-0 max-h-48 overflow-auto rounded-lg p-2.5 font-mono text-[0.72rem] leading-snug whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]',
  );
  return (
    <section aria-label={labels.flowDetails.replace('{message}', step.label)}>
      <Tabs defaultValue="headers">
        <TabsList className={cn(styles.well, 'h-7')}>
          <TabsTrigger value="headers" className="text-xs">
            {labels.flowHeaders}
          </TabsTrigger>
          <TabsTrigger value="sdp" className="text-xs">
            {labels.flowSdp}
          </TabsTrigger>
          <TabsTrigger value="raw" className="text-xs">
            {labels.flowRaw}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="headers">
          <div tabIndex={0} className={cn(styles.well, 'max-h-48 overflow-auto rounded-lg')}>
            <table className="w-full border-collapse font-mono text-[0.72rem]" translate="no">
              <caption className="p-2 text-left font-semibold text-foreground">
                {step.parts.startLine}
              </caption>
              <tbody>
                {step.parts.headers.map((header, index) => (
                  <tr key={index} className="border-t border-border align-top">
                    <th scope="row" className="px-2 py-1 text-left font-semibold whitespace-nowrap">
                      {header.name}
                    </th>
                    <td className="px-2 py-1 [overflow-wrap:anywhere]">{header.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
        <TabsContent value="sdp">
          {step.parts.body === '' ? (
            <p className="m-0 text-xs text-muted-foreground">{labels.flowNoSdp}</p>
          ) : (
            <pre tabIndex={0} translate="no" className={pre}>
              {step.parts.body}
            </pre>
          )}
        </TabsContent>
        <TabsContent value="raw">
          <pre tabIndex={0} translate="no" className={pre}>
            {step.message.text}
          </pre>
        </TabsContent>
      </Tabs>
    </section>
  );
}
