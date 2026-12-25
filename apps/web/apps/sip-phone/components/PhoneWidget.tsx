'use client';

/**
 * `PhoneWidget`: the browser phone as a widget that floats in the window's bottom-right
 * corner. It starts as a round button with a hint beside it; opened, it is a small panel with
 * the address to call, a menu, volume and the call buttons; during a call the dial pad rolls
 * out with the keys sent so far above it. Built from shadcn/ui parts; the host app passes the
 * config, its demo apps, words and the menu's content.
 *
 * @packageDocumentation
 */

import { Mic, MicOff, Minus, MoreVertical, Phone, PhoneOff, Volume2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import type { CallProblem, CallState } from '@/apps/sip-phone/core/call-state';
import type { SipAdapter, WebPhoneConfig } from '@/apps/sip-phone/core/sip-adapter';
import { useAudioLevel } from '@/apps/sip-phone/react/use-audio-level';
import { useWebPhone } from '@/apps/sip-phone/react/use-web-phone';
import { AddressField, type PhoneApp } from './AddressField';
import { HintCard } from './HintCard';
import { defaultLabels, formatDuration, statusText, type PhoneLabels } from './labels';
import { MicrophoneNotice } from './MicrophoneNotice';

/** The keys of a phone's dial pad, in reading order. */
export const dialKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

/** How long the phone waits for the microphone before showing its notice, in milliseconds. */
export const microphoneNoticeDelayMs = 2000;

/** Props of {@link PhoneWidget}. */
export interface PhoneWidgetProps {
  /** Where each call's session comes from. */
  readonly config: WebPhoneConfig;
  /** Makes the SIP adapter for one call. */
  readonly createAdapter: () => SipAdapter;
  /** The demo apps to suggest; the first is in the address field to begin with. */
  readonly apps: readonly PhoneApp[];
  /** The panel's heading. */
  readonly title: string;
  /** The About dialog's content. */
  readonly about: ReactNode;
  /** The Help dialog's content. */
  readonly help: ReactNode;
  /** Words to change from {@link defaultLabels}. */
  readonly labels?: Partial<PhoneLabels>;
  /** Shown under the controls, such as links to the site's privacy notice. */
  readonly footer?: ReactNode;
  /** More help to show under the status after a call fails with a problem, such as links. */
  readonly problemHelp?: Partial<Readonly<Record<CallProblem, ReactNode>>>;
}

/**
 * The microphone's level for assistive technology: a visually hidden `meter`. Sighted visitors
 * see the level as the green fill in the mute button's icon ({@link MicrophoneFill}).
 */
function MicrophoneLevel({ level, label }: { readonly level: number; readonly label: string }) {
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
      className="sr-only"
    />
  );
}

/**
 * The mute button's microphone icon with its capsule filled green from the bottom up to the
 * current level, so the visitor sees the browser hears them. The fill is lucide's Mic capsule
 * (`rect x=9 y=2 width=6 height=13 rx=3`, 1 unit of stroke around it) drawn over the icon,
 * since lucide has no capsule on its own. It moves by transforms only: its window slides up
 * while the capsule inside slides back down by the same amount, so the capsule stays put.
 */
function MicrophoneFill({ level }: { readonly level: number }) {
  // The capsule with its stroke spans y 1 to 16 of the icon's 24 units.
  const hidden = `${((1 + 15 * (1 - level)) / 24) * 100}%`;
  const motion = 'transition-transform duration-75 ease-out motion-reduce:transition-none';
  return (
    <span aria-hidden="true" className="relative inline-flex size-4">
      <Mic className="absolute inset-0" />
      <span
        className={cn('absolute inset-0 overflow-hidden', motion)}
        style={{ transform: `translateY(${hidden})` }}
      >
        <svg
          viewBox="0 0 24 24"
          className={cn('absolute inset-0 size-4 text-green-600 dark:text-green-400', motion)}
          style={{ transform: `translateY(-${hidden})` }}
        >
          <rect
            x="9"
            y="2"
            width="6"
            height="13"
            rx="3"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </span>
    </span>
  );
}

/** Which of the menu's dialogs is open. */
type MenuDialog = 'about' | 'settings' | 'help';

/** Where the hint setting is kept between visits. */
const hintsKey = 'sip-phone:hints';

/** Whole seconds since `since`, updated every second while `since` is set. */
function useSecondsSince(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  // Until the first tick, `now` may be from before the call was answered.
  return since === undefined ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

/**
 * Whether to show the microphone notice: after {@link microphoneNoticeDelayMs} of waiting for
 * the browser, and after a call failed because the microphone was blocked or missing.
 */
function useMicrophoneNotice(state: CallState): boolean {
  const waiting = state.status === 'connecting' && state.phase === 'microphone';
  // The wait that has run long, by its state object; a new wait is a new object.
  const [slow, setSlow] = useState<CallState | undefined>();
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(state), microphoneNoticeDelayMs);
    return () => clearTimeout(timer);
  }, [waiting, state]);
  if (waiting) return slow === state;
  if (state.status !== 'idle' || state.last?.kind !== 'failed') return false;
  return state.last.problem === 'microphone-blocked' || state.last.problem === 'no-microphone';
}

/** Whether the visitor wants the hint beside the corner button, kept in local storage. */
function useHintSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const saved = window.localStorage.getItem(hintsKey);
    // Read after hydration, so the server and the first render agree.
    if (saved === 'off') queueMicrotask(() => setOn(false));
  }, []);
  const change = (next: boolean) => {
    setOn(next);
    window.localStorage.setItem(hintsKey, next ? 'on' : 'off');
  };
  return [on, change];
}

/**
 * The phone widget.
 *
 * @param props - See {@link PhoneWidgetProps}.
 * @returns The corner button and, when opened, the panel.
 */
export function PhoneWidget({
  config,
  createAdapter,
  apps,
  title,
  about,
  help,
  labels: changes,
  footer,
  problemHelp,
}: PhoneWidgetProps) {
  const labels: PhoneLabels = { ...defaultLabels, ...changes };
  const { state, microphone, remoteStream, sentDigits, call, hangUp, toggleMute, sendDigit } =
    useWebPhone(config, createAdapter);
  const micLevel = useAudioLevel(microphone);
  const [open, setOpen] = useState(false);
  const failedHelp =
    state.status === 'idle' && state.last?.kind === 'failed'
      ? problemHelp?.[state.last.problem]
      : undefined;
  const [opened, setOpened] = useState(false);
  const [address, setAddress] = useState(apps[0]?.uri ?? '');
  const [volume, setVolume] = useState(80);
  const [dialog, setDialog] = useState<MenuDialog | undefined>();
  const [hints, setHints] = useHintSetting();
  const audio = useRef<HTMLAudioElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const panelId = useId();
  const headingId = useId();
  const historyId = useId();
  const idle = state.status === 'idle';
  const inCall = state.status === 'in-call';
  const seconds = useSecondsSince(inCall ? state.answeredAt : undefined);
  const microphoneNotice = useMicrophoneNotice(state);

  useEffect(() => {
    if (audio.current !== null) audio.current.srcObject = remoteStream ?? null;
  }, [remoteStream]);

  useEffect(() => {
    if (audio.current !== null) audio.current.volume = volume / 100;
  }, [volume]);

  // During a call, typing a digit on the keyboard presses that key.
  useEffect(() => {
    if (!inCall) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input, textarea, select')) return;
      if ((dialKeys as readonly string[]).includes(event.key)) sendDigit(event.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inCall, sendDigit]);

  const expand = () => {
    setOpen(true);
    setOpened(true);
  };
  const minimize = () => {
    returnFocus.current = true;
    setOpen(false);
  };
  // Once the corner button is back, focus moves to it from the panel that went away.
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    launcher.current?.focus();
  }, [open]);
  const placeCall = (event: FormEvent) => {
    event.preventDefault();
    if (idle && address.trim() !== '') call(address.trim());
  };

  return (
    <div
      className="fixed z-40 flex flex-col items-end gap-3"
      style={{
        right: 'max(1rem, env(safe-area-inset-right))',
        bottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
    >
      <section
        id={panelId}
        aria-labelledby={headingId}
        className={cn(
          'relative w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lg',
          'origin-bottom-right animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none',
          // The hidden attribute hides it only without a display class.
          open && 'flex',
        )}
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) minimize();
        }}
      >
        {microphoneNotice ? (
          <div className="absolute -top-3 -left-3">
            <MicrophoneNotice labels={labels} />
          </div>
        ) : null}

        <div className="flex items-center gap-1">
          <h2 id={headingId} className="m-0 min-w-0 flex-1 truncate text-base font-semibold">
            {title}
          </h2>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={labels.menu}>
                <MoreVertical aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setDialog('about')}>
                {labels.about}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('settings')}>
                {labels.settings}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('help')}>{labels.help}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={labels.minimize}
            aria-controls={panelId}
            aria-expanded={open}
            onClick={minimize}
          >
            <Minus aria-hidden="true" />
          </Button>
        </div>

        <form className="flex flex-col gap-3" onSubmit={placeCall}>
          <AddressField
            apps={apps}
            value={address}
            onValueChange={setAddress}
            disabled={!idle}
            labels={labels}
          />

          <div className="flex min-h-[2lh] items-start justify-between gap-3 text-sm">
            {/* Announced when it changes. The timer sits outside it, or it would be read every second. */}
            <p className="m-0 min-w-0 text-muted-foreground" role="status">
              {statusText(state, labels)}
            </p>
            {inCall ? (
              <p className="m-0 shrink-0 font-mono tabular-nums">
                <span className="sr-only">{labels.callLength} </span>
                {formatDuration(seconds)}
              </p>
            ) : null}
          </div>

          {failedHelp === undefined ? null : (
            <div className="text-sm text-muted-foreground">{failedHelp}</div>
          )}

          {idle ? null : (
            <div className="flex flex-col gap-2 animate-in fade-in-0 slide-in-from-bottom-2 duration-200 motion-reduce:animate-none">
              <div className="flex items-center gap-2 text-sm">
                <span id={historyId} className="text-muted-foreground">
                  {labels.keysSent}
                </span>
                <output
                  aria-labelledby={historyId}
                  className="min-h-6 min-w-0 flex-1 truncate rounded-sm bg-muted px-2 text-right font-mono tracking-widest"
                >
                  {sentDigits}
                </output>
              </div>
              <div role="group" aria-label={labels.dialPad} className="grid grid-cols-3 gap-2">
                {dialKeys.map((key) => (
                  <Button
                    key={key}
                    type="button"
                    variant="outline"
                    className="min-h-11 font-mono text-lg"
                    disabled={!inCall}
                    onClick={() => sendDigit(key)}
                  >
                    {key}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {idle ? (
              <Button
                key="call"
                type="submit"
                className="min-h-11 flex-1"
                disabled={address.trim() === ''}
              >
                <Phone aria-hidden="true" />
                {labels.call}
              </Button>
            ) : (
              <Button
                key="hang-up"
                type="button"
                variant="destructive"
                className="min-h-11 flex-1"
                disabled={state.status === 'ending'}
                onClick={hangUp}
              >
                <PhoneOff aria-hidden="true" />
                {labels.hangUp}
              </Button>
            )}
            <Toggle
              variant="outline"
              className="size-11"
              aria-label={labels.mute}
              pressed={inCall && state.muted}
              disabled={!inCall}
              onPressedChange={toggleMute}
            >
              {inCall && state.muted ? (
                <MicOff aria-hidden="true" />
              ) : microphone === undefined ? (
                <Mic aria-hidden="true" />
              ) : (
                <MicrophoneFill level={micLevel} />
              )}
            </Toggle>
            {microphone === undefined ? null : (
              <MicrophoneLevel level={micLevel} label={labels.microphoneLevel} />
            )}
          </div>
        </form>

        <div className="flex items-center gap-3">
          <Volume2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <Slider
            thumbLabel={labels.volume}
            min={0}
            max={100}
            step={5}
            value={[volume]}
            onValueChange={([next]) => {
              if (next !== undefined) setVolume(next);
            }}
          />
        </div>

        {footer === undefined ? null : (
          <div className="text-xs text-muted-foreground">{footer}</div>
        )}
      </section>

      <div className="flex items-center gap-3">
        {!open && !opened && hints ? <HintCard hints={labels.hints} /> : null}
        <Button
          ref={launcher}
          type="button"
          aria-label={inCall ? labels.open + labels.openInCall : labels.open}
          aria-controls={panelId}
          aria-expanded={open}
          onClick={() => (open ? minimize() : expand())}
          hidden={open}
          // The button's own display class would beat the hidden attribute, so hide it by class too.
          className={cn('relative size-14 rounded-full shadow-lg', open && 'hidden')}
        >
          <Phone aria-hidden="true" className="size-6" />
          {idle ? null : (
            <span
              aria-hidden="true"
              className="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-background bg-emerald-500"
            />
          )}
        </Button>
      </div>

      <Dialog open={dialog !== undefined} onOpenChange={(next) => !next && setDialog(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === 'about'
                ? labels.about
                : dialog === 'help'
                  ? labels.help
                  : labels.settings}
            </DialogTitle>
            <DialogDescription className="sr-only">{title}</DialogDescription>
          </DialogHeader>
          {dialog === 'about' ? (
            <div className="flex flex-col gap-3 text-sm">{about}</div>
          ) : dialog === 'help' ? (
            <div className="flex flex-col gap-3 text-sm">{help}</div>
          ) : (
            <div className="flex items-center gap-3">
              <Checkbox
                id={`${panelId}-hints`}
                checked={hints}
                onCheckedChange={(checked) => setHints(checked === true)}
              />
              <Label htmlFor={`${panelId}-hints`}>{labels.showHints}</Label>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* The far end's audio. No controls: the phone's own buttons and slider are the controls. */}
      <audio ref={audio} autoPlay hidden />
    </div>
  );
}
