'use client';

/**
 * A finished call drawn as a ladder: a lane for the browser and one for the bridge it called
 * through (or the far end's own server), and an arrow between them for each SIP message,
 * labeled with the method or the response. Pointing at an arrow lights up the request and the responses that go with it;
 * choosing one opens its headers, SDP and raw text below the ladder.
 *
 * Each arrow is a button in an ordered list, so the ladder reads and works from the keyboard as
 * a list of messages; the lanes and arrow lines are drawn with SVG and CSS around them.
 *
 * @packageDocumentation
 */

import { Fragment, useId, useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { LoggedMessage } from '@/apps/sip-phone/core/call-history';
import {
  flowLanes,
  flowMedia,
  flowSteps,
  type FlowMedia,
  statusClass,
  type FlowLane,
  type FlowRoute,
  type FlowStep,
} from '@/apps/sip-phone/core/sip-flow';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Props of {@link CallFlow}. */
export interface CallFlowProps {
  /** The call's cleaned SIP messages. */
  readonly log: readonly LoggedMessage[];
  /** The address called, without `sip:`, for the ladder's name. */
  readonly address: string;
  /** How the call reached the far end, which decides the lanes. */
  readonly route: FlowRoute;
  /** The words to use. */
  readonly labels: PhoneLabels;
}

/** The text color of an arrow: requests in blue, responses by their class. */
const tone = (step: FlowStep): string => {
  if (step.kind === 'refusal') return 'text-(--phone-refused)';
  if (step.status === undefined) return 'text-(--phone-sent)';
  const tones = {
    provisional: 'text-muted-foreground',
    success: 'text-(--phone-received)',
    redirect: 'text-(--phone-redirect)',
    failure: 'text-(--phone-refused)',
  } as const;
  return tones[statusClass(step.status)];
};

/** What a refusal's mark says: refused, and the bridge's answer if it sent one. */
const refusalText = (step: FlowStep, labels: PhoneLabels) =>
  step.status === undefined
    ? labels.flowRefused
    : labels.flowRefusedWith.replace('{status}', String(step.status));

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

/** The audio's line: dashed, with a head at each end, since it flows both ways. */
function MediaLine() {
  return (
    <svg
      aria-hidden="true"
      className="block h-2.5 w-full overflow-visible"
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
    >
      <line
        x1="4"
        y1="5"
        x2="96"
        y2="5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="5 3"
        vectorEffect="non-scaling-stroke"
      />
      <path d="M100 5 L93 0.5 L93 9.5 Z M0 5 L7 0.5 L7 9.5 Z" fill="currentColor" />
    </svg>
  );
}

/** Each lane's width; the space between lanes shares what is left. */
const laneWidth = '4.5rem';

/** The grid both the lane names and every arrow's row are laid out on. */
const columns = (lanes: number) =>
  `3rem ${Array.from({ length: lanes }, () => laneWidth).join(' minmax(1.5rem, 1fr) ')}`;

/** The grid column a lane's center sits in, counted from 1: the time takes the first. */
const laneColumn = (index: number) => 2 + index * 2;

/** The ladder of one finished call, with the chosen message's details under it. */
export function CallFlow({ log, address, route, labels }: CallFlowProps) {
  const lanes = flowLanes(route, log);
  const { kind } = route;
  const steps = useMemo(() => flowSteps(log, { kind }), [log, kind]);
  const media = useMemo(() => flowMedia(steps), [steps]);
  // The audio runs from the browser to the far end: Asterisk when it has a lane, else the
  // bridge's, where the relay sits.
  const mediaEnd = lanes.includes('server') ? lanes.indexOf('server') : lanes.length - 1;
  const mediaText = (item: FlowMedia) =>
    [
      item.codec === undefined
        ? labels.flowMediaPlain
        : labels.flowMedia.replace('{codec}', item.codec),
      ...(item.relay ? [labels.flowMediaRelay] : []),
    ].join(', ');
  const [pointed, setPointed] = useState<number | undefined>();
  const [chosen, setChosen] = useState<number | undefined>();
  const detailsId = useId();
  const lit = pointed ?? chosen;
  const litTransaction = lit === undefined ? undefined : steps[lit]?.transaction;
  const step = chosen === undefined ? undefined : steps[chosen];
  const laneName: Record<FlowLane, string> = {
    browser: labels.flowBrowser,
    bridge: labels.flowBridge,
    server: route.kind === 'direct' ? labels.flowFarEnd : labels.flowServer,
    app: labels.flowApp,
  };
  const grid = { gridTemplateColumns: columns(lanes.length) };

  if (steps.length === 0)
    return <p className="m-0 text-sm text-muted-foreground">{labels.emptyLog}</p>;

  /** The lane lines down a row, behind its arrow. */
  const laneLines = lanes.map((lane, index) => (
    <span
      key={lane}
      aria-hidden="true"
      className="row-start-1 self-stretch bg-[linear-gradient(currentColor,currentColor)] bg-[length:1px_100%] bg-center bg-no-repeat text-[color-mix(in_oklab,var(--color-muted-foreground)_45%,transparent)]"
      style={{ gridColumn: laneColumn(index) }}
    />
  ));

  return (
    // Fills the drawer it sits in; the ladder scrolls within it, and the details add to it.
    <div className="flex flex-auto flex-col gap-2">
      <div
        className={cn(styles.well, 'min-h-24 grow basis-0 overflow-auto rounded-lg px-2 pb-1.5')}
      >
        <div
          aria-hidden="true"
          className="sticky top-0 z-10 grid [background:inherit] pt-1.5 text-center text-[0.7rem] font-semibold text-foreground"
          style={grid}
        >
          {lanes.map((lane, index) => (
            <span key={lane} style={{ gridColumn: laneColumn(index) }}>
              {laneName[lane]}
            </span>
          ))}
        </div>
        <ol aria-label={labels.flowOf.replace('{address}', address)} className="m-0 list-none p-0">
          {steps.map((item, index) => {
            const from = lanes.indexOf(item.from);
            const to = lanes.indexOf(item.to);
            const right = to > from;
            const related =
              lit === index ||
              (litTransaction !== undefined && item.transaction === litTransaction);
            const audio = media.find((each) => each.after === index);
            return (
              <Fragment key={index}>
                <li>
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
                    style={grid}
                    className={cn(
                      'grid w-full cursor-pointer items-center rounded-md border-0 bg-transparent p-0 text-left font-mono text-(length:--phone-log-size) text-foreground',
                      'transition-[background-color] outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      related && 'bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)]',
                      chosen === index &&
                        'bg-[color-mix(in_oklab,var(--color-primary)_26%,transparent)]',
                    )}
                  >
                    <span className="col-start-1 row-start-1 pr-1 text-right text-muted-foreground tabular-nums">
                      +{seconds(item.message.at)}
                      <span className="sr-only"> s, </span>
                    </span>
                    {laneLines}
                    <span
                      className={cn('row-start-1 flex flex-col py-0.5', tone(item))}
                      style={{
                        gridColumn: `${laneColumn(Math.min(from, to))} / ${laneColumn(Math.max(from, to)) + 1}`,
                        // An arrow runs from lane center to lane center; a refusal sits on its lane.
                        paddingInline: item.kind === 'refusal' ? 0 : `calc(${laneWidth} / 2)`,
                      }}
                    >
                      <span className="truncate text-center font-semibold" translate="no">
                        {item.kind === 'refusal' ? refusalText(item, labels) : item.label}
                      </span>
                      {item.kind === 'refusal' ? (
                        <>
                          <span className="sr-only">, {laneName.bridge}</span>
                          <span aria-hidden="true" className="text-center leading-none">
                            ✕
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="sr-only">
                            , {laneName[item.from]} {labels.flowTo} {laneName[item.to]}
                          </span>
                          <Arrow right={right} />
                        </>
                      )}
                    </span>
                  </button>
                </li>
                {audio === undefined ? null : (
                  <li
                    style={grid}
                    className="grid items-center font-mono text-(length:--phone-log-size)"
                    data-media=""
                  >
                    <span className="col-start-1 row-start-1" />
                    {laneLines}
                    <span
                      className="row-start-1 flex flex-col py-0.5 text-[var(--phone-live)]"
                      style={{
                        gridColumn: `${laneColumn(0)} / ${laneColumn(mediaEnd) + 1}`,
                        paddingInline: `calc(${laneWidth} / 2)`,
                      }}
                    >
                      <span className="truncate text-center font-semibold">{mediaText(audio)}</span>
                      <MediaLine />
                    </span>
                  </li>
                )}
              </Fragment>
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
    'm-0 max-h-48 overflow-auto rounded-lg p-2.5 font-mono text-(length:--phone-log-size) leading-snug whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]',
  );
  if (step.kind === 'refusal') {
    return (
      <section aria-label={labels.flowDetails.replace('{message}', refusalText(step, labels))}>
        <p className="m-0 text-xs text-muted-foreground">{labels.flowRefusedHelp}</p>
      </section>
    );
  }
  if (step.summary) {
    return (
      <section
        aria-label={labels.flowDetails.replace('{message}', step.label)}
        className="flex flex-col gap-2"
      >
        <p className="m-0 text-xs text-muted-foreground">{labels.flowAppHelp}</p>
        <pre tabIndex={0} data-call-log="" translate="no" className={pre}>
          {step.parts.body}
        </pre>
      </section>
    );
  }
  return (
    <section aria-label={labels.flowDetails.replace('{message}', step.label)}>
      <Tabs defaultValue="headers">
        <TabsList className={cn(styles.well, 'h-7')}>
          <TabsTrigger value="headers" className="text-xs text-muted-foreground">
            {labels.flowHeaders}
          </TabsTrigger>
          <TabsTrigger value="sdp" className="text-xs text-muted-foreground">
            {labels.flowSdp}
          </TabsTrigger>
          <TabsTrigger value="raw" className="text-xs text-muted-foreground">
            {labels.flowRaw}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="headers">
          <div
            tabIndex={0}
            data-call-log=""
            className={cn(styles.well, 'max-h-48 overflow-auto rounded-lg')}
          >
            <table
              className="w-full border-collapse font-mono text-(length:--phone-log-size)"
              translate="no"
            >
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
            <pre tabIndex={0} data-call-log="" translate="no" className={pre}>
              {step.parts.body}
            </pre>
          )}
        </TabsContent>
        <TabsContent value="raw">
          <pre tabIndex={0} data-call-log="" translate="no" className={pre}>
            {step.message.text}
          </pre>
        </TabsContent>
      </Tabs>
    </section>
  );
}
