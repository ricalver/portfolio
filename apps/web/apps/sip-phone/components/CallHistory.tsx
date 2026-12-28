'use client';

/**
 * The phone's recent calls, newest first: one listing per call with its address, how it went,
 * and a redial button. Opening a listing rolls a drawer out under it, pushing the calls below
 * down, while the drawer that was open rolls back up; the list keeps its order. The drawer's
 * tabs show the call's details: its SIP log, and the same messages drawn as a ladder.
 *
 * @packageDocumentation
 */

import { Fragment, useCallback, useId, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, PhoneIncoming } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { CallRecord, CallResult, LoggedMessage } from '@/apps/sip-phone/core/call-history';
import type { FlowRoute } from '@/apps/sip-phone/core/sip-flow';
import type { CallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import { CallAudio } from './CallAudio';
import { CallFlow } from './CallFlow';
import { formatDuration, type PhoneLabels } from './labels';
import styles from './phone.module.css';
import { RedialIcon } from './RedialIcon';

/** Props of {@link CallHistory}. */
export interface CallHistoryProps {
  /** The calls, newest first. */
  readonly calls: readonly CallRecord[];
  /** Whether a call can be placed now; the redial buttons are off otherwise. */
  readonly canCall: boolean;
  /** Calls `target` again. */
  readonly onRedial: (target: string) => void;
  /**
   * Told which call's drawer is open, or `undefined` when none is, such as to widen the window
   * for its log.
   */
  readonly onDrawerChange?: (id: string | undefined) => void;
  /**
   * The browser's own recordings, by call id, for each call's Audio tab. Only a call made with
   * recordings turned off has no such tab.
   */
  readonly recordings?: ReadonlyMap<string, CallRecording> | undefined;
  /** Fill the height it is given and scroll in it, rather than keep its own list heights. */
  readonly fill?: boolean | undefined;
  /** The words to use. */
  readonly labels: PhoneLabels;
}

/** A listing's short result: the call's length, or why it has none. */
export function resultText(result: CallResult, labels: PhoneLabels): string {
  if (result.kind === 'answered') return formatDuration(result.seconds);
  return result.kind === 'failed' ? labels.failed : labels.notAnswered;
}

/** The address without its `sip:` scheme, as the listing shows it. */
const shortAddress = (target: string) => target.replace(/^sips?:/i, '');

/**
 * A call's SIP log as plain text: each message under a line with its time from the start of
 * the call and its direction, with a blank line between messages.
 *
 * @param log - The call's messages.
 * @param labels - The words for each direction.
 * @returns The text, or an empty string when there are no messages.
 */
export function formatLog(log: readonly LoggedMessage[], labels: PhoneLabels): string {
  return log.map((message) => `${logHeading(message, labels)}\n${message.text}`).join('\n\n');
}

/** The line above a message in the log: its time from the start of the call and its direction. */
function logHeading({ at, direction, status }: LoggedMessage, labels: PhoneLabels): string {
  const seconds = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(at / 1000);
  const which = {
    sent: `→ ${labels.sent}`,
    received: `← ${labels.received}`,
    forwarded: `⇢ ${labels.forwarded}`,
    refused: `✕ ${labels.refused}${status === undefined ? '' : ` (${status})`}`,
  }[direction];
  return `+${seconds} s  ${which}`;
}

/** The open listing's drawer: tabs with the call's details. */
function CallDrawer({
  id,
  call,
  recording,
  labels,
}: {
  readonly id: string;
  readonly call: CallRecord;
  readonly recording: CallRecording | undefined;
  readonly labels: PhoneLabels;
}) {
  const route: FlowRoute = call.direct === true ? { kind: 'direct' } : { kind: 'bridge' };
  return (
    // As tall as the list's room, less the listing and half the next one, which shows below it.
    // The log and the ladder take what is left of that and scroll (`basis-0`); a message's details
    // and the recording's controls make the drawer taller, and push the older calls down.
    <div id={id} className="flex min-h-(--drawer-height) flex-col px-1 pt-2 pb-1">
      {/* A panel that isn't shown keeps its `hidden`: a display class on it would show it. */}
      <Tabs defaultValue="flow" className="flex-auto flex-col">
        <TabsList className={cn(styles.well, 'h-8')}>
          <TabsTrigger value="flow" className="text-xs text-muted-foreground">
            {labels.flow}
          </TabsTrigger>
          <TabsTrigger value="logs" className="text-xs text-muted-foreground">
            {labels.logs}
          </TabsTrigger>
          {call.recordingOff === true ? null : (
            <TabsTrigger value="audio" className="text-xs text-muted-foreground">
              {labels.audio}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="flow" className="flex-auto flex-col [&:not([hidden])]:flex">
          <CallFlow
            log={call.log}
            address={shortAddress(call.target)}
            route={route}
            labels={labels}
          />
        </TabsContent>
        <TabsContent value="logs" className="flex-auto flex-col [&:not([hidden])]:flex">
          {call.log.length === 0 ? (
            <p className="m-0 text-sm text-muted-foreground">{labels.emptyLog}</p>
          ) : (
            <pre
              // Scrolls with the keyboard too; the phone leaves its arrow keys alone here.
              tabIndex={0}
              data-call-log=""
              aria-label={labels.logOf.replace('{address}', shortAddress(call.target))}
              translate="no"
              className={cn(
                styles.well,
                'm-0 min-h-0 grow basis-0 overflow-auto rounded-lg p-2.5 font-mono text-(length:--phone-log-size) leading-snug whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]',
              )}
            >
              {/* The same text as formatLog, with each message's heading picked out. */}
              {call.log.map((message, index) => (
                <Fragment key={index}>
                  {index === 0 ? '' : '\n\n'}
                  <span
                    className={cn(
                      'font-semibold',
                      {
                        sent: 'text-(--phone-sent)',
                        received: 'text-(--phone-received)',
                        forwarded: 'text-(--phone-forwarded)',
                        refused: 'text-(--phone-refused)',
                      }[message.direction],
                    )}
                  >
                    {logHeading(message, labels)}
                  </span>
                  {`\n${message.text}`}
                </Fragment>
              ))}
            </pre>
          )}
        </TabsContent>
        {call.recordingOff === true ? null : (
          <TabsContent value="audio">
            <CallAudio
              recording={recording}
              address={shortAddress(call.target)}
              startedAt={call.startedAt}
              labels={labels}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

/** The recent calls, with redial buttons and a drawer of details under the open one. */
export function CallHistory({
  calls,
  canCall,
  onRedial,
  onDrawerChange,
  recordings,
  fill = false,
  labels,
}: CallHistoryProps) {
  const [openId, setOpenId] = useState<string | undefined>();
  const [listOpen, setListOpen] = useState(true);
  const headingId = useId();
  const drawerIds = useId();
  // The list's height, which an open drawer fills but for half a listing.
  const list = useRef<HTMLUListElement>(null);
  const [room, setRoom] = useState<number | undefined>();
  // Closing the heading takes the list off the page, and opening it makes a new one. A ref that
  // measures sees each of them, where an effect would go on measuring the first.
  const measureList = useCallback(
    (element: HTMLUListElement | null) => {
      list.current = element;
      if (!fill || element === null || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => setRoom(element.clientHeight));
      observer.observe(element);
      return () => {
        observer.disconnect();
        list.current = null;
      };
    },
    [fill],
  );
  // A listing is 2.5rem with 0.25rem between them; the list has 0.125rem of padding.
  const drawerHeight = {
    // Never so short that the log has no room: then the list scrolls instead.
    '--drawer-height': `max(14rem, calc(${fill && room !== undefined ? `${room}px` : '24rem'} - 2.5rem - 1.5rem - 0.25rem))`,
  } as CSSProperties;

  if (calls.length === 0) return null;
  return (
    <Collapsible open={listOpen} onOpenChange={setListOpen} asChild>
      <section
        aria-labelledby={headingId}
        className={cn('flex min-h-0 flex-col gap-1.5', fill && 'flex-1')}
      >
        <h3 id={headingId} className="m-0 text-sm font-semibold text-muted-foreground">
          <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-1.5 rounded-md bg-transparent px-0.5 py-0.5 text-left text-inherit">
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 transition-transform motion-reduce:transition-none',
                !listOpen && '-rotate-90',
              )}
            />
            {labels.recentCalls}
          </CollapsibleTrigger>
        </h3>
        <CollapsibleContent className={cn('flex min-h-0 flex-col', fill && 'flex-1')}>
          {/* Two calls tall, then it scrolls; an open drawer gets room for its log. */}
          <ul
            ref={measureList}
            style={drawerHeight}
            className={cn(
              'm-0 flex min-h-0 list-none flex-col gap-1 overflow-y-auto p-0.5',
              fill ? 'flex-1' : openId === undefined ? 'max-h-[5.5rem]' : 'max-h-[24rem]',
            )}
          >
            {calls.map((call) => {
              const expanded = call.id === openId;
              const address = shortAddress(call.target);
              const drawerId = `${drawerIds}-${call.id}`;
              return (
                <li key={call.id} className={cn('shrink-0 rounded-[10px]', expanded && styles.key)}>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      aria-expanded={expanded}
                      aria-controls={drawerId}
                      className="h-10 min-w-0 flex-1 justify-between gap-3 rounded-[10px] px-2.5 font-normal text-foreground"
                      onClick={(event) => {
                        const next = expanded ? undefined : call.id;
                        setOpenId(next);
                        onDrawerChange?.(next);
                        // The opened call moves to the top of the list, so half the next listing
                        // shows below it. Only the list scrolls, not the window around it.
                        const listing = event.currentTarget.closest('li');
                        if (next === undefined) return;
                        // Once the drawers have rolled: until then the one closing above moves it.
                        const roll = listing?.querySelector(':scope > [data-open]');
                        const scroll = () => {
                          const box = list.current;
                          if (listing === null || box === null) return;
                          const by =
                            listing.getBoundingClientRect().top -
                            box.getBoundingClientRect().top -
                            2;
                          box.scrollTo?.({ top: box.scrollTop + by, behavior: 'smooth' });
                        };
                        let done = false;
                        const once = () => {
                          if (done) return;
                          done = true;
                          scroll();
                        };
                        const rolled = (event: Event) => {
                          if (event.target !== roll) return;
                          if ((event as TransitionEvent).propertyName !== 'grid-template-rows')
                            return;
                          roll?.removeEventListener('transitionend', rolled);
                          once();
                        };
                        roll?.addEventListener('transitionend', rolled);
                        // Without a transition (reduced motion), it never ends.
                        setTimeout(once, 400);
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {call.incoming === true ? (
                          <PhoneIncoming
                            role="img"
                            aria-label={labels.callback}
                            className="size-3.5 shrink-0 text-muted-foreground"
                          />
                        ) : null}
                        {call.incoming === true ? ' ' : null}
                        <span className="min-w-0 truncate font-mono text-sm" translate="no">
                          {address}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 text-sm tabular-nums',
                          call.result.kind === 'failed'
                            ? 'text-(--phone-refused)'
                            : 'text-muted-foreground',
                        )}
                      >
                        {resultText(call.result, labels)}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-10 shrink-0 rounded-[10px] text-foreground"
                      aria-label={labels.redial.replace('{address}', address)}
                      // A callback came from an app; calling it back isn't a call to make again.
                      disabled={!canCall || call.incoming === true}
                      onClick={() => onRedial(call.target)}
                    >
                      <RedialIcon aria-hidden="true" className="size-[18px]" />
                    </Button>
                  </div>
                  {/* Rolls out and back like the dial pad, so one closes while the next opens. */}
                  <div
                    className={styles.roll}
                    data-open={expanded}
                    aria-hidden={!expanded}
                    inert={!expanded}
                  >
                    {/* The roll folds its child to nothing only when the child has no height of
                        its own, so the drawer's height sits one level in. */}
                    <div>
                      <CallDrawer
                        id={drawerId}
                        call={call}
                        recording={recordings?.get(call.id)}
                        labels={labels}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}
