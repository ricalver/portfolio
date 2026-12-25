'use client';

/**
 * The phone's recent calls: one listing per call with its address, how it went, and a redial
 * button. Opening a listing slides it to the top of the list with a drawer under it, which
 * pushes the newer calls down; the drawer's tabs show the call's details (its SIP log, for now).
 *
 * The slide is Motion's layout animation, moving each listing by transform only. Reduced
 * motion turns it off.
 *
 * @packageDocumentation
 */

import { PhoneOutgoing } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Fragment, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { CallRecord, CallResult, LoggedMessage } from '@/apps/sip-phone/core/call-history';
import { formatDuration, type PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Props of {@link CallHistory}. */
export interface CallHistoryProps {
  /** The calls, newest first. */
  readonly calls: readonly CallRecord[];
  /** Whether a call can be placed now; the redial buttons are off otherwise. */
  readonly canCall: boolean;
  /** Calls `target` again. */
  readonly onRedial: (target: string) => void;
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
function logHeading({ at, direction }: LoggedMessage, labels: PhoneLabels): string {
  const seconds = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(at / 1000);
  return `+${seconds} s  ${direction === 'sent' ? `→ ${labels.sent}` : `← ${labels.received}`}`;
}

/** The open listing's drawer: tabs with the call's details. */
function CallDrawer({
  id,
  call,
  labels,
}: {
  readonly id: string;
  readonly call: CallRecord;
  readonly labels: PhoneLabels;
}) {
  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.18 }}
      className="px-1 pt-2 pb-1"
    >
      <Tabs defaultValue="logs">
        <TabsList className={cn(styles.well, 'h-8')}>
          <TabsTrigger value="logs" className="text-xs">
            {labels.logs}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="logs">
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
                'm-0 max-h-60 overflow-auto rounded-lg p-2.5 font-mono text-[0.72rem] leading-snug whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]',
              )}
            >
              {/* The same text as formatLog, with each message's heading picked out. */}
              {call.log.map((message, index) => (
                <Fragment key={index}>
                  {index === 0 ? '' : '\n\n'}
                  <span
                    className={cn(
                      'font-semibold',
                      message.direction === 'sent' ? 'text-[#8fd3ff]' : 'text-[#9ee6b8]',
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
      </Tabs>
    </motion.div>
  );
}

/** The recent calls, with redial buttons and a drawer of details under the open one. */
export function CallHistory({ calls, canCall, onRedial, labels }: CallHistoryProps) {
  const [openId, setOpenId] = useState<string | undefined>();
  const list = useRef<HTMLUListElement>(null);
  const headingId = useId();
  const drawerId = useId();
  const open = calls.find((call) => call.id === openId);
  // The open call moves to the top; the rest keep their order, newest first.
  const ordered = open === undefined ? calls : [open, ...calls.filter((call) => call !== open)];

  if (calls.length === 0) return null;
  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
        <h3 id={headingId} className="m-0 px-0.5 text-sm font-semibold text-muted-foreground">
          {labels.recentCalls}
        </h3>
        <ul ref={list} className="m-0 flex max-h-80 list-none flex-col gap-1 overflow-y-auto p-0.5">
          {ordered.map((call) => {
            const expanded = call === open;
            const address = shortAddress(call.target);
            return (
              <motion.li
                key={call.id}
                layout="position"
                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                className={cn('rounded-[10px]', expanded && styles.key)}
              >
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    aria-expanded={expanded}
                    aria-controls={expanded ? drawerId : undefined}
                    className="h-10 min-w-0 flex-1 justify-between gap-3 rounded-[10px] px-2.5 font-normal text-foreground"
                    onClick={() => {
                      setOpenId(expanded ? undefined : call.id);
                      list.current?.scrollTo?.({ top: 0 });
                    }}
                  >
                    <span className="min-w-0 truncate font-mono text-sm" translate="no">
                      {address}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-sm tabular-nums',
                        call.result.kind === 'failed' ? 'text-[#ff9ba4]' : 'text-muted-foreground',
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
                    disabled={!canCall}
                    onClick={() => onRedial(call.target)}
                  >
                    <PhoneOutgoing aria-hidden="true" className="size-4" />
                  </Button>
                </div>
                <AnimatePresence initial={false}>
                  {expanded ? (
                    <CallDrawer key={call.id} id={drawerId} call={call} labels={labels} />
                  ) : null}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </ul>
      </section>
    </MotionConfig>
  );
}
