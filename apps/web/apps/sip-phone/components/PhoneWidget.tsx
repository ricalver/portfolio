'use client';

/**
 * `PhoneWidget`: the browser phone as a small window docked in the page's bottom-right corner.
 * It starts as a round button; opened, the window slides up with the address to call, the
 * call buttons and the volume. Once a call is answered the dial pad rolls out, and it rolls
 * away again when the call ends, leaving the last address and how long the call lasted.
 *
 * The window keeps its own dark navy look whatever the page's theme (`phone.module.css`).
 * Problems drop in as banners at its top and stay until fixed. While it has focus, the number
 * keys press the dial pad, Enter calls and hangs up, and Space mutes.
 *
 * Built from shadcn/ui parts; the host app passes the config, its demo apps, words and the
 * menu's content.
 *
 * @packageDocumentation
 */

import {
  Grid3x3,
  Grip,
  Mic,
  MicOff,
  Minus,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MotionConfig, motion, type Transition } from 'motion/react';
import { Resizable } from 're-resizable';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import PillNav from '@/components/ui/pill-nav';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';
import { isSafariEngine } from '@/apps/sip-phone/core/browser';
import type { CallProblem, CallState } from '@/apps/sip-phone/core/call-state';
import type {
  MicrophoneChoice,
  SipAdapter,
  WebPhoneConfig,
} from '@/apps/sip-phone/core/sip-adapter';
import { defaultHistoryMinutes } from '@/apps/sip-phone/core/call-history';
import { onPhoneOpenRequest } from '@/apps/sip-phone/core/open-request';
import { useAudioLevel } from '@/apps/sip-phone/react/use-audio-level';
import { useMediaDevices, type AllowResult } from '@/apps/sip-phone/react/use-media-devices';
import { useCallHistory } from '@/apps/sip-phone/react/use-call-history';
import type { startCallRecording } from '@/apps/sip-phone/adapters/call-recorder';
import { RecordingFields, useRecordingSettings } from './RecordingFields';
import { LogSizeField, PhoneThemeContext, ThemeField, useLookSettings } from './LookFields';
import { useMovable, usePhoneScreen, type Offset } from '@/apps/sip-phone/react/use-movable';
import {
  clampPhoneSize,
  resizeStep,
  minPhoneSize,
  usePhoneSize,
  type PhoneSize,
} from '@/apps/sip-phone/react/use-phone-size';
import { containTouch } from '@/apps/sip-phone/react/contain-touch';
import { useFitLevel } from '@/apps/sip-phone/react/use-fit-level';
import { useKeyTones } from '@/apps/sip-phone/react/use-key-tones';
import { askToNotify, useRinger } from '@/apps/sip-phone/react/use-ringer';
import { useWebPhone } from '@/apps/sip-phone/react/use-web-phone';
import { readStored, writeStored } from '@/apps/sip-phone/core/local-store';
import { AddressField, withoutScheme, withScheme, type PhoneApp } from './AddressField';
import { CallHistory } from './CallHistory';
import { DevicePicker } from './DeviceFields';
import { defaultLabels, formatDuration, outcomeText, statusText, type PhoneLabels } from './labels';
import { MicrophoneAlert, UnblockSteps, type MicrophoneTrouble } from './MicrophoneAlert';
import { PhoneLauncher } from './PhoneLauncher';
import styles from './phone.module.css';
import { SafariNotice } from './SafariNotice';
import { VolumeControl } from './VolumeControl';

/**
 * How the controls slide as they fold and unfold. They animate only when the fold changes
 * (`layoutDependency`), so they move with the window as it is dragged or resized, not after it.
 */
const foldMotion: Transition = { duration: 0.22, ease: [0.2, 0, 0, 1] };

/**
 * The height a section's content takes: its children in the flow, at their own heights.
 * (`scrollHeight` would count Motion's transforms mid-slide.)
 */
function contentHeight(section: HTMLElement | null): number | undefined {
  if (section === null) return undefined;
  let total = 0;
  for (const child of Array.from(section.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const place = getComputedStyle(child).position;
    if (place !== 'absolute' && place !== 'fixed') total += child.offsetHeight;
  }
  return total;
}

/** The keys of a phone's dial pad, in reading order. */
export const dialKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

/** How long the phone waits for the microphone before showing its alert, in milliseconds. */
export const microphoneNoticeDelayMs = 2000;

/** One topic in the Settings dialog: a heading and its settings. */
function SettingsGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3
        id={id}
        className="m-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The browser never changes while the page is open. */
const subscribeToNothing = () => () => undefined;

/** The default {@link PhoneWidgetProps.topInset}: the page covers none of the screen's top. */
const noInset = () => 0;

/** Props of {@link PhoneWidget}. */
export interface PhoneWidgetProps {
  /** Starts the browser's own recording of a call; defaults to the browser's recorder. */
  readonly startRecording?: typeof startCallRecording;
  /** Where each call's session comes from. */
  readonly config: WebPhoneConfig;
  /** Makes the SIP adapter for one call. */
  readonly createAdapter: () => SipAdapter;
  /** The demo apps to suggest; the first is in the address field to begin with. */
  readonly apps: readonly PhoneApp[];
  /** The window's title. */
  readonly title: string;
  /** The About dialog's content. */
  readonly about: ReactNode;
  /** The Help dialog's content. */
  readonly help: ReactNode;
  /** Words to change from {@link defaultLabels}. */
  readonly labels?: Partial<PhoneLabels>;
  /** Shown in a bar along the window's bottom, such as links to the site's privacy notice. */
  readonly footer?: ReactNode;
  /**
   * The ring for a call coming in, as files to try in turn, such as an Ogg then an M4A for
   * Safari. Without them the phone makes North America's ring, which sounds like a call going
   * out.
   */
  readonly ringTone?: readonly string[];
  /** More help to show in the banner after a call fails with a problem, such as links. */
  readonly problemHelp?: Partial<Readonly<Record<CallProblem, ReactNode>>>;
  /**
   * How many minutes after a call ends a newly loaded page still lists it. While the page stays
   * open, nothing leaves the list for its age; the list also ends with the browser session. Defaults to {@link defaultHistoryMinutes}.
   */
  readonly historyMinutes?: number;
  /**
   * How much of the top of the screen the page covers, in pixels, such as a sticky header's
   * bottom edge. The window grows and moves only below it. None by default.
   */
  readonly topInset?: () => number;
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
    <span aria-hidden="true" className="relative inline-flex size-[18px]">
      <Mic className="absolute inset-0 size-[18px]" />
      <span
        className={cn('absolute inset-0 overflow-hidden', motion)}
        style={{ transform: `translateY(${hidden})` }}
      >
        <svg
          viewBox="0 0 24 24"
          className={cn('absolute inset-0 size-[18px] text-green-400', motion)}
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

/** The corner button's width and height, in pixels. */
const launcherSize = 60;

/** How much one arrow key press changes the volume, in percent. */
export const volumeStep = 5;

/** Which of the menu's dialogs is open. */
type MenuDialog = 'about' | 'settings' | 'help';

/** The Settings dialog's tabs. */
type SettingsTab = 'window' | 'audio' | 'apps';
/**
 * A settings tab's panel. The panels share one grid cell and the hidden ones keep their space,
 * so the dialog is as tall as the tallest tab and never changes size or moves the tabs.
 */
const tabPanel = 'col-start-1 row-start-1 flex flex-col gap-5';

const settingsTabs: readonly SettingsTab[] = ['window', 'audio', 'apps'];

/**
 * The delays the call return app's callback (ADR 0044) may wait, in seconds, and the one it
 * starts on. The bridge holds any delay to 5 to 60 seconds.
 */
const callReturnDelays = [5, 10, 15, 30, 45, 60];
const defaultCallReturnDelay = 15;
/** Where the call return delay is kept, in localStorage. */
const callReturnKey = 'sip-phone:call-return-delay';

/** Every edge and corner of the window takes a drag that resizes it. */
const allEdges = {
  top: true,
  right: true,
  bottom: true,
  left: true,
  topRight: true,
  bottomRight: true,
  bottomLeft: true,
  topLeft: true,
} as const;

/** The edges of a window pinned to its corner: those that face away from the corner. */
const cornerEdges = { top: true, left: true, topLeft: true } as const;

/** The space a window keeps from the screen's edges, in pixels (1rem). */
const screenMargin = 16;

/**
 * The largest size a drag on one edge or corner can reach: the edge being dragged stops at the
 * screen's margin, so the window never runs off the screen and is pushed back.
 *
 * @param direction - The edge or corner dragged, as re-resizable names it, such as `bottom`.
 * @param from - The window's place on the screen as the drag began.
 * @param screen - The screen's width and height, and the height the page's header takes.
 * @returns The largest width and height.
 */
export function edgeRoom(
  direction: string,
  from: Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left' | 'width' | 'height'>,
  screen: PhoneSize & { readonly inset: number },
): PhoneSize {
  const across = /right/i.test(direction)
    ? screen.width - screenMargin - from.right
    : /left/i.test(direction)
      ? from.left - screenMargin
      : 0;
  const down = /bottom/i.test(direction)
    ? screen.height - screenMargin - from.bottom
    : /top/i.test(direction)
      ? from.top - screenMargin - screen.inset
      : 0;
  return {
    width: from.width + Math.max(0, across),
    height: from.height + Math.max(0, down),
  };
}

/** The edges' handles, inside the window, whose overflow and corners would clip them outside. */
const edgeHandles: Record<keyof typeof allEdges, CSSProperties> = {
  top: { top: 0, height: 6 },
  right: { right: 0, width: 6 },
  bottom: { bottom: 0, height: 6 },
  left: { left: 0, width: 6 },
  topRight: { top: 0, right: 0, width: 20, height: 20 },
  bottomRight: { bottom: 0, right: 0, width: 20, height: 20 },
  bottomLeft: { bottom: 0, left: 0, width: 20, height: 20 },
  topLeft: { top: 0, left: 0, width: 20, height: 20 },
};

/**
 * How far to move a window anchored at its bottom-right corner, so the edge being dragged
 * follows the pointer: a right or bottom edge moves with the size; the others stay put.
 *
 * @param direction - The edge or corner dragged, as re-resizable names it, such as `bottomRight`.
 * @param from - The size as the drag began.
 * @param to - The size now.
 * @returns The move, in pixels.
 */
export function edgeShift(direction: string, from: PhoneSize, to: PhoneSize): Offset {
  return {
    x: /right/i.test(direction) ? to.width - from.width : 0,
    y: /bottom/i.test(direction) ? to.height - from.height : 0,
  };
}

/** The call return delay kept in local storage, read after hydration. */
function useCallReturnDelay(): [number, (seconds: number) => void] {
  const [seconds, setSeconds] = useState(defaultCallReturnDelay);
  useEffect(() => {
    const saved = Number(readStored(callReturnKey));
    if (callReturnDelays.includes(saved)) queueMicrotask(() => setSeconds(saved));
  }, []);
  const change = (next: number) => {
    setSeconds(next);
    writeStored(callReturnKey, String(next));
  };
  return [seconds, change];
}

/** Where the settings are kept between visits. */
const microphoneKey = 'sip-phone:microphone';
const movableKey = 'sip-phone:movable';

/** Where the resize setting is kept, in localStorage. */
const resizableKey = 'sip-phone:resizable';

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
 * Why the phone has no microphone, if it needs to say: after {@link microphoneNoticeDelayMs}
 * of waiting for the browser, and after a call failed because the microphone was blocked or
 * missing.
 */
function useMicrophoneTrouble(state: CallState): MicrophoneTrouble | undefined {
  const waiting = state.status === 'connecting' && state.phase === 'microphone';
  // The wait that has run long, by its state object; a new wait is a new object.
  const [slow, setSlow] = useState<CallState | undefined>();
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(state), microphoneNoticeDelayMs);
    return () => clearTimeout(timer);
  }, [waiting, state]);
  if (waiting) return slow === state ? 'waiting' : undefined;
  if (state.status !== 'idle' || state.last?.kind !== 'failed') return undefined;
  if (state.last.problem === 'microphone-blocked') return 'blocked';
  if (state.last.problem === 'no-microphone') return 'missing';
  return undefined;
}

/** An on/off setting kept in local storage, read after hydration. */
function useStoredSetting(key: string, initial: boolean): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(initial);
  useEffect(() => {
    const saved = readStored(key);
    // Read after hydration, so the server and the first render agree.
    if (saved !== null) queueMicrotask(() => setOn(saved === 'on'));
  }, [key]);
  const change = (next: boolean) => {
    setOn(next);
    writeStored(key, next ? 'on' : 'off');
  };
  return [on, change];
}

/**
 * Whether a key press comes from a field that takes typing, where keys must type, or from a
 * recording's player, which has keys of its own.
 */
function typingIn(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('input, textarea, select, audio, [contenteditable="true"], [role="slider"]') !==
      null
  );
}

/**
 * Whether a key press comes from a menu, list or tab list, which moves through itself with
 * arrows, or from a call log, which scrolls with them.
 */
function inList(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest(
      '[role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [role="tablist"], [data-call-log]',
    ) !== null
  );
}

/**
 * Whether a key press comes from a control, where Enter and Space press that control, or from a
 * call log, where Space scrolls.
 */
function onControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a[href], [role="menuitem"], [role="option"], [data-call-log]') !== null
  );
}

/**
 * The phone widget.
 *
 * @param props - See {@link PhoneWidgetProps}.
 * @returns The corner button and, when opened, the window.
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
  ringTone,
  problemHelp,
  historyMinutes = defaultHistoryMinutes,
  startRecording,
  topInset = noInset,
}: PhoneWidgetProps) {
  const labels: PhoneLabels = { ...defaultLabels, ...changes };
  const history = useCallHistory(historyMinutes);
  const [recordingSettings, changeRecording] = useRecordingSettings();
  const [look, changeLook] = useLookSettings();
  const phone = useWebPhone(config, createAdapter, {
    onCallEnd: history.add,
    recording: recordingSettings.keep
      ? {
          settings: recordingSettings,
          onRecorded: history.addRecording,
          ...(startRecording === undefined ? {} : { start: startRecording }),
        }
      : undefined,
  });
  const { state, microphone, remoteStream, sentDigits, lastCall } = phone;
  const micLevel = useAudioLevel(microphone);
  const devices = useMediaDevices();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState(withoutScheme(apps[0]?.uri ?? ''));
  const [volume, setVolume] = useState(80);
  const [soundMuted, setSoundMuted] = useState(false);
  const [dialog, setDialog] = useState<MenuDialog | undefined>();
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('window');
  /** Each settings page sits beside the shown one, so a change of tab slides them sideways. */
  const slideFrom = (tab: SettingsTab): CSSProperties => ({
    translate: `${(settingsTabs.indexOf(tab) - settingsTabs.indexOf(settingsTab)) * 100}% 0`,
  });
  const [movableSetting, setMovable] = useStoredSetting(movableKey, false);
  const [resizableSetting, setResizable] = useStoredSetting(resizableKey, false);
  const [size, setSize] = usePhoneSize();
  const [settingsAllow, setSettingsAllow] = useState<AllowResult | undefined>();
  // The failed state whose microphone alert the visitor closed with Done.
  const [fixed, setFixed] = useState<CallState | undefined>();
  const phoneScreen = usePhoneScreen();
  const movable = movableSetting && !phoneScreen;
  // Phones keep the window docked full width, so it resizes only on larger screens.
  const resizable = resizableSetting && !phoneScreen;
  // The size while a drag is under way, kept once it ends.
  const [dragSize, setDragSize] = useState<PhoneSize | undefined>();
  // The window's size as a drag began, which re-resizable's changes are measured from.
  const dragStart = useRef<PhoneSize>(minPhoneSize);
  // Where the window was as a drag began, which limits how far each edge can go.
  const dragFrom = useRef<DOMRect | undefined>(undefined);
  // Turning Resize controls off keeps the size the visitor gave it; phones keep their own.
  const shownSize = phoneScreen ? undefined : resizable ? (dragSize ?? size) : size;
  // How far a drag on the right or bottom edge has moved the window, so that edge follows.
  const [dragShift, setDragShift] = useState<Offset>({ x: 0, y: 0 });
  const audio = useRef<HTMLAudioElement>(null);
  const panel = useRef<HTMLElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const corner = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  const returnFocus = useRef(false);
  const move = useMovable(movable, panel, topInset);
  // The page's header, read when the window opens and whenever the screen changes size.
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!open) return;
    const update = () => setInset(Math.max(0, topInset()));
    queueMicrotask(update);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [open, topInset]);
  // A call's log is wider than the phone, so the window widens while one is open.
  const [logId, setLogId] = useState<string | undefined>();
  const logOpen = logId !== undefined && history.calls.some((call) => call.id === logId);
  const panelId = useId();
  const headingId = useId();
  const historyId = useId();
  const movableNoteId = useId();
  const idle = state.status === 'idle';
  const inCall = state.status === 'in-call';
  const seconds = useSecondsSince(inCall ? state.answeredAt : undefined);
  const trouble = useMicrophoneTrouble(state);
  const microphoneTrouble = fixed === state ? undefined : trouble;
  const failed = idle && state.last?.kind === 'failed' ? state.last : undefined;
  // Other problems get the plain banner; the microphone ones get their own alert.
  const problem = failed !== undefined && trouble === undefined ? failed : undefined;
  const ended = idle && state.last?.kind === 'ended' ? lastCall : undefined;
  // Calls use the microphone when the visitor wants it and the browser allows it. Without it
  // they still go through, sending silence. Until the browser has been asked ("prompt", or
  // "unknown" where it can't say), a call asks for it as it starts, and goes on silent if the
  // visitor says no.
  const [microphoneWanted, setMicrophoneWanted] = useStoredSetting(microphoneKey, true);
  const [callReturnDelay, setCallReturnDelay] = useCallReturnDelay();
  const usesMicrophone =
    microphoneWanted && devices.permission !== 'prompt' && devices.permission !== 'denied';
  // Set once a request to turn it on was refused: the browser won't ask again, so the alert
  // shows how to unblock it.
  const [askMicrophone, setAskMicrophone] = useState(false);
  const turnOnMicrophone = async (): Promise<AllowResult> => {
    setMicrophoneWanted(true);
    const result = devices.permission === 'granted' ? 'granted' : await devices.allow();
    if (result !== 'granted') setAskMicrophone(true);
    return result;
  };
  const safari = useSyncExternalStore(
    subscribeToNothing,
    () => isSafariEngine(navigator),
    () => false,
  );
  const [safariNoticeClosed, setSafariNoticeClosed] = useState(false);
  const safariNotice = safari && !safariNoticeClosed;
  const alertTrouble: MicrophoneTrouble | undefined =
    microphoneTrouble ?? (askMicrophone ? 'blocked' : undefined);
  // The mute button has nothing to mute without a microphone.
  const microphoneOff = inCall ? microphone === undefined : !usesMicrophone;

  useEffect(() => {
    if (audio.current !== null) audio.current.srcObject = remoteStream ?? null;
  }, [remoteStream]);

  useEffect(() => {
    if (audio.current === null) return;
    audio.current.volume = volume / 100;
    audio.current.muted = soundMuted;
  }, [volume, soundMuted]);

  useEffect(() => {
    const element = audio.current;
    if (element === null || !devices.canPickSpeaker || !('setSinkId' in element)) return;
    element.setSinkId(devices.speakerId ?? '').catch(() => undefined);
  }, [devices.canPickSpeaker, devices.speakerId]);

  // The visitor hears each key's tone, which the call itself sends without sound.
  const playKeyTone = useKeyTones({
    volume: soundMuted ? 0 : volume / 100,
    speakerId: devices.canPickSpeaker ? devices.speakerId : undefined,
  });
  // A call coming in, such as an app's callback, rings, and opens the phone if it is minimized.
  useRinger({
    ringing: state.status === 'incoming',
    volume: soundMuted ? 0 : volume / 100,
    speakerId: devices.canPickSpeaker ? devices.speakerId : undefined,
    ...(ringTone === undefined ? {} : { tone: ringTone }),
    title: labels.incoming,
    body: `${labels.callback} ${address}`,
  });
  const [seenStatus, setSeenStatus] = useState(state.status);
  if (seenStatus !== state.status) {
    setSeenStatus(state.status);
    if (state.status === 'incoming') setOpen(true);
  }
  const pressKey = (key: string) => {
    if (phone.state.status !== 'in-call') return;
    phone.sendDigit(key);
    playKeyTone(key);
  };

  const expand = () => {
    focusOnOpen.current = true;
    setOpen(true);
  };
  // A button elsewhere on the page can open the phone too; if it is open, it gets the focus.
  useEffect(
    () =>
      onPhoneOpenRequest(() => {
        focusOnOpen.current = true;
        setOpen(true);
        panel.current?.focus();
      }),
    [],
  );
  // Minimizing shrinks the window into the corner button, then hides it. Where nothing can
  // animate (reduced motion, or no Web Animations), it hides at once.
  const [closing, setClosing] = useState(false);
  const shrinking = useRef<Animation | undefined>(undefined);
  const finishClosing = () => {
    returnFocus.current = true;
    setClosing(false);
    setOpen(false);
  };
  // The move between the window and the corner button, for minimizing and its reverse.
  const toCorner = (): string | undefined => {
    const element = panel.current;
    const target = corner.current;
    const still =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (element === null || target === null || typeof element.animate !== 'function' || still) {
      return undefined;
    }
    const from = element.getBoundingClientRect();
    // The corner holds the button, 60 pixels square, at its bottom-right.
    const to = target.getBoundingClientRect();
    const dx = to.right - launcherSize / 2 - (from.left + from.width / 2);
    const dy = to.bottom - launcherSize / 2 - (from.top + from.height / 2);
    const scale = Math.min(launcherSize / from.width, launcherSize / from.height);
    return `translate(${dx}px, ${dy}px) scale(${scale})`;
  };
  const minimize = () => {
    if (closing) return;
    const corner = toCorner();
    if (corner === undefined) {
      finishClosing();
      return;
    }
    setClosing(true);
    const shrink = panel.current?.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: corner, opacity: 0.2 },
      ],
      // It holds its end until the window is hidden, or the window would flash back to full size.
      { duration: 320, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' },
    );
    if (shrink === undefined) return finishClosing();
    shrinking.current = shrink;
    shrink.onfinish = finishClosing;
    shrink.oncancel = finishClosing;
  };
  // Opening is the same move in reverse: the window grows out of the corner button.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open && shrinking.current !== undefined) {
      const done = shrinking.current;
      shrinking.current = undefined;
      done.oncancel = null;
      done.cancel();
    }
    if (!opened) return;
    const corner = toCorner();
    if (corner === undefined) return;
    panel.current?.animate(
      [
        { transform: corner, opacity: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 320, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
    );
  });
  // On a touch screen, a drag on the window never scrolls the page behind it.
  useEffect(() => (panel.current === null ? undefined : containTouch(panel.current)), []);
  // Focus follows the window: into it when it opens, back to the corner button when it closes.
  useEffect(() => {
    if (open && focusOnOpen.current) {
      focusOnOpen.current = false;
      panel.current?.focus();
    }
    if (!open && returnFocus.current) {
      returnFocus.current = false;
      launcher.current?.focus();
    }
  }, [open]);

  // When the focused button goes away (Call turns into Cancel, then Hang up), focus would drop
  // out of the phone and its keys would stop working: keep it in the window.
  useEffect(() => {
    if (!open || closing) return;
    const focused = document.activeElement;
    if (focused === null || focused === document.body)
      panel.current?.focus({ preventScroll: true });
  }, [open, closing, state.status]);

  const callAddress = (text: string) => {
    if (!idle || text.trim() === '') return;
    const { microphoneId, permission } = devices;
    const choice: MicrophoneChoice =
      !microphoneWanted || permission === 'denied'
        ? { none: true }
        : {
            ...(microphoneId === undefined ? {} : { deviceId: microphoneId }),
            ...(permission === 'granted' ? {} : { orSilence: true }),
          };
    const target = withScheme(text);
    // An app that calls back may ring while the visitor is on another tab.
    if (apps.some((app) => app.callsBack === true && app.uri === target)) askToNotify();
    phone.call(target, choice, { callbackDelaySeconds: callReturnDelay });
  };
  const placeCall = () => callAddress(address);
  const redial = (target: string) => {
    setAddress(withoutScheme(target));
    callAddress(target);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    placeCall();
  };

  const changeVolume = (by: number) => {
    setVolume((now) => Math.min(100, Math.max(0, (soundMuted ? 0 : now) + by)));
    setSoundMuted(false);
  };

  // While the window has focus: the number keys press the dial pad, Enter calls, answers or
  // hangs up, Space mutes, the arrow keys change the volume, and Escape hangs up and minimizes.
  // In a field keys type, and on a button Enter and Space press it. Of these only the arrows
  // repeat while held.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (!idle) phone.hangUp();
      minimize();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || typingIn(event.target)) return;
    const arrows: Readonly<Record<string, number>> = {
      ArrowUp: volumeStep,
      ArrowRight: volumeStep,
      ArrowDown: -volumeStep,
      ArrowLeft: -volumeStep,
    };
    const arrow = arrows[event.key];
    // Menus and lists use the arrows themselves.
    if (arrow !== undefined && !inList(event.target)) {
      event.preventDefault();
      changeVolume(arrow);
      return;
    }
    if ((dialKeys as readonly string[]).includes(event.key)) {
      if (!inCall) return;
      event.preventDefault();
      if (!event.repeat) pressKey(event.key);
      return;
    }
    if (onControl(event.target)) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      if (idle) placeCall();
      else if (state.status === 'incoming') phone.answer();
      else phone.hangUp();
    } else if (event.key === ' ' && !microphoneOff) {
      event.preventDefault();
      if (!event.repeat) phone.toggleMute();
    }
  };

  /** The most room the window has: the screen less its margins and the page's header. */
  const room = (): PhoneSize => ({
    width: window.innerWidth - 32,
    height: window.innerHeight - 32 - inset,
  });
  /** The size a drag has reached: within the screen's room and the dragged edge's. */
  const dragged = (direction: string, delta: { width: number; height: number }) => {
    const most = room();
    const from = dragFrom.current;
    const edge =
      from === undefined
        ? most
        : edgeRoom(direction, from, {
            width: window.innerWidth,
            height: window.innerHeight,
            inset,
          });
    return clampPhoneSize(
      {
        width: dragStart.current.width + delta.width,
        height: dragStart.current.height + delta.height,
      },
      { width: Math.min(most.width, edge.width), height: Math.min(most.height, edge.height) },
    );
  };
  /** Arrow keys on the resize handle: left and up grow the window, away from its corner. */
  const onResizeKey = (event: KeyboardEvent<HTMLElement>) => {
    const change = (
      { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<
        string,
        readonly [number, number]
      >
    )[event.key];
    const element = panel.current;
    if (change === undefined || element === null) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? resizeStep * 4 : resizeStep;
    const now = shownSize ?? { width: element.offsetWidth, height: element.offsetHeight };
    setSize(
      clampPhoneSize(
        { width: now.width + change[0] * step, height: now.height + change[1] * step },
        room(),
      ),
    );
  };

  // re-resizable passes these on to the section, though its types don't list them.
  const sectionProps: HTMLAttributes<HTMLElement> & Record<`data-${string}`, unknown> = {
    id: panelId,
    'aria-labelledby': headingId,
    tabIndex: -1,
    hidden: !open,
    onKeyDown,
    'data-closing': closing,
    'data-phone-theme': look.theme,
  };

  const position: CSSProperties = phoneScreen
    ? { paddingBottom: 'env(safe-area-inset-bottom)', maxHeight: `calc(100dvh - ${inset}px)` }
    : {
        maxHeight: `calc(100dvh - 2rem - ${inset}px)`,
        right: 'max(1rem, env(safe-area-inset-right))',
        bottom: 'max(1rem, env(safe-area-inset-bottom))',
        translate: `${move.offset.x + dragShift.x}px ${move.offset.y + dragShift.y}px`,
      };
  const lookStyle = { '--phone-log-size': `${look.logSize}px` } as CSSProperties;
  const popup = cn(styles.theme, styles.popup);

  const volumeControl = (
    <VolumeControl
      volume={volume}
      muted={soundMuted}
      onVolumeChange={setVolume}
      onMutedChange={setSoundMuted}
      labels={labels}
    />
  );
  // Recent calls get a separator of their own once the window has a set height.
  const split = shownSize !== undefined && history.calls.length > 0;

  // The controls never scroll: as the room shrinks they fold, a step at a time, and unfold as
  // it grows. 1 tucks the volume into a popover; 2 to 5 make the keys smaller and regroup them,
  // 3x4, 4x3, 6x2 and 12x1 where the width takes it; 6 tucks them into a popover; 7 moves the
  // call's buttons beside the address, which then leaves out `sip:` and the host if it must.
  const controlsBox = useRef<HTMLDivElement>(null);
  const controlsGrid = useRef<HTMLDivElement>(null);
  const fit = useFitLevel({
    box: split ? controlsBox : panel,
    watch: controlsGrid,
    need: () => (split ? controlsGrid.current?.offsetHeight : contentHeight(panel.current)),
    last: 7,
    content: [
      split,
      state.status,
      ended?.target,
      alertTrouble,
      problem?.problem,
      safariNotice,
      history.calls.length,
      logId,
      usesMicrophone,
    ].join('|'),
    enabled: open && !closing,
  });
  // How short the controls can get, folded all the way: the address row, the status under it
  // and the padding. The separator can go up to there. Worked out from the status, not by
  // folding, so it changes with what the status says but never in the middle of a drag (a new
  // limit then would end the drag).
  const statusBlock = useRef<HTMLDivElement>(null);
  const [controlsFloor, setControlsFloor] = useState(120);
  useLayoutEffect(() => {
    const keepFloor = () => {
      const status = statusBlock.current?.offsetHeight;
      // The row is 48 px, 14 px over the status, and 12 px of padding close the panel.
      if (status !== undefined && status > 0) setControlsFloor(48 + 14 + status + 12);
    };
    keepFloor();
  });
  const volumeTucked = fit >= 1;
  const keysTucked = inCall && fit >= 6;
  const beside = fit >= 7;
  const smallKeys = fit >= 2;
  const keyColumns = fit >= 5 ? 'wide' : fit >= 4 ? 6 : fit >= 3 ? 4 : 3;

  const keysSent = (small: boolean) => (
    <div
      className={cn(
        styles.well,
        'flex items-center gap-2 rounded-[10px] px-3.5 text-muted-foreground',
        small ? 'h-9' : 'h-12',
      )}
    >
      <span id={historyId} className="shrink-0 text-sm">
        {labels.keysSent}
      </span>
      <output
        aria-labelledby={historyId}
        className="min-w-0 flex-1 truncate text-right font-mono text-xl tracking-[0.12em] text-foreground tabular-nums"
      >
        {sentDigits}
      </output>
    </div>
  );
  const dialPad = (columns: 3 | 4 | 6 | 'wide', small: boolean) => (
    <div
      role="group"
      aria-label={labels.dialPad}
      className={cn(
        'grid p-0.5',
        small ? 'gap-1.5' : 'gap-2',
        columns === 3 && 'grid-cols-3',
        columns === 4 && 'grid-cols-4',
        columns === 6 && 'grid-cols-6',
        // 12 in a row only where each key keeps 28 px; 6 in two rows otherwise.
        columns === 'wide' && 'grid-cols-6 @min-[402px]:grid-cols-12',
      )}
    >
      {dialKeys.map((key) => (
        <motion.div key={key} layout="position" layoutDependency={fit} transition={foldMotion}>
          <Button
            type="button"
            className={cn(
              styles.key,
              'w-full rounded-[10px] font-mono text-foreground active:scale-95 motion-reduce:active:scale-100',
              small ? 'h-9 text-lg' : 'h-12 text-xl',
            )}
            onClick={() => pressKey(key)}
          >
            {key}
          </Button>
        </motion.div>
      ))}
    </div>
  );
  const callLabel = (icon: ReactNode, text: string) => (
    <>
      {icon}
      {beside ? <span className="sr-only">{text}</span> : text}
    </>
  );
  const callSize = beside ? 'size-12 shrink-0 px-0' : 'h-12 min-w-0 flex-1';

  // The call's controls, over the recent calls: a grid, so a part can move to another row
  // without being made again (and losing the focus), and Motion slides it there.
  const controls = (
    <div
      ref={controlsGrid}
      className={cn(
        // Rows are spaced by margins, not a gap: the closed dial pad's row must take no room.
        '@container grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2',
        split && 'pb-3',
      )}
    >
      {keysTucked ? (
        <motion.div
          className="col-start-1 row-start-1"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={foldMotion}
        >
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                className={cn(styles.key, 'size-12 rounded-xl text-foreground')}
                aria-label={labels.dialPad}
              >
                <Grid3x3 aria-hidden="true" className="size-[18px]" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              ref={containTouch}
              align="start"
              data-phone-theme={look.theme}
              className={cn(popup, 'flex w-64 flex-col gap-2.5 rounded-xl p-2.5')}
            >
              {keysSent(true)}
              {dialPad(3, false)}
            </PopoverContent>
          </Popover>
        </motion.div>
      ) : null}

      <motion.div
        layout="position"
        layoutDependency={fit}
        transition={foldMotion}
        className={cn(
          'row-start-1 min-w-0',
          keysTucked ? 'col-start-2' : 'col-start-1',
          beside ? 'col-end-3' : 'col-end-4',
        )}
      >
        <AddressField
          apps={apps}
          value={address}
          onValueChange={setAddress}
          disabled={!idle}
          squeeze={beside}
          labels={labels}
        />
      </motion.div>

      <div
        ref={statusBlock}
        className="col-span-full mt-3.5 flex flex-col gap-0.5 px-0.5 text-muted-foreground"
      >
        <div className="flex items-baseline justify-between gap-3">
          {/* Announced when it changes. The timer sits outside it, or it would be read every second. */}
          <p className="m-0 min-w-0" role="status">
            {statusText(state, labels)}
          </p>
          {inCall ? (
            <p className="m-0 shrink-0 font-semibold text-foreground tabular-nums">
              <span className="sr-only">{labels.callLength} </span>
              {formatDuration(seconds)}
            </p>
          ) : null}
        </div>
        {idle && !usesMicrophone && alertTrouble === undefined ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-sm text-foreground underline"
              onClick={() => void turnOnMicrophone()}
            >
              {labels.turnOnMicrophone}
            </Button>
            <span
              aria-hidden="true"
              className="size-5 rounded-full bg-(--phone-badge) text-center text-[13px] leading-5 font-bold text-white"
            >
              !
            </span>
          </div>
        ) : null}
        {ended === undefined ? null : (
          // The address and the call's length on one line.
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <p className="m-0 min-w-0 truncate font-mono" translate="no">
              <span className="sr-only">{labels.lastCall}: </span>
              {ended.target}
            </p>
            {ended.seconds === undefined ? null : (
              <p className="m-0 shrink-0 tabular-nums">
                <span className="sr-only">{labels.callLength} </span>
                {formatDuration(ended.seconds)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* The dial pad rolls out once the call is answered, and back up when it ends. */}
      {keysTucked ? null : (
        <div
          className={cn(styles.roll, 'col-span-full data-[open=true]:mt-3.5')}
          data-open={inCall}
          aria-hidden={!inCall}
          inert={!inCall}
        >
          <div className={cn('flex flex-col', smallKeys ? 'gap-2' : 'gap-3.5')}>
            {keysSent(smallKeys)}
            {dialPad(keyColumns, smallKeys)}
          </div>
        </div>
      )}

      <motion.div
        layout="position"
        layoutDependency={fit}
        transition={foldMotion}
        className={cn(
          'flex items-center gap-2.5',
          beside ? 'col-start-3 row-start-1 gap-2' : 'col-span-full mt-3.5',
        )}
      >
        {idle ? (
          <Button
            key="call"
            type="submit"
            className={cn(styles.call, callSize, 'rounded-xl text-base font-semibold')}
            disabled={address.trim() === ''}
          >
            {callLabel(<Phone aria-hidden="true" />, labels.call)}
          </Button>
        ) : state.status === 'incoming' ? (
          <>
            <Button
              key="answer"
              type="button"
              className={cn(styles.call, callSize, 'rounded-xl text-base font-semibold')}
              onClick={phone.answer}
            >
              {callLabel(<PhoneIncoming aria-hidden="true" />, labels.answer)}
            </Button>
            <Button
              key="decline"
              type="button"
              className={cn(styles.hangUp, callSize, 'rounded-xl text-base font-semibold')}
              onClick={phone.hangUp}
            >
              {callLabel(<PhoneOff aria-hidden="true" />, labels.decline)}
            </Button>
          </>
        ) : state.status === 'connecting' ||
          state.status === 'calling' ||
          state.status === 'waiting' ? (
          <Button
            key="cancel"
            type="button"
            className={cn(
              styles.key,
              callSize,
              'rounded-xl text-base font-semibold text-foreground',
            )}
            onClick={phone.hangUp}
          >
            {callLabel(<PhoneOff aria-hidden="true" />, labels.cancel)}
          </Button>
        ) : (
          <Button
            key="hang-up"
            type="button"
            className={cn(
              styles.hangUp,
              callSize,
              'rounded-xl text-base font-semibold disabled:opacity-50',
            )}
            disabled={state.status === 'ending'}
            onClick={phone.hangUp}
          >
            {callLabel(<PhoneOff aria-hidden="true" />, labels.hangUp)}
          </Button>
        )}
        <Toggle
          className={cn(
            styles.key,
            'size-12 shrink-0 rounded-xl text-foreground data-[state=on]:text-(--phone-muted-on) disabled:opacity-50',
            microphoneOff && 'text-muted-foreground',
          )}
          aria-label={microphoneOff ? labels.microphoneIsOff : labels.mute}
          pressed={!microphoneOff && phone.muted}
          disabled={microphoneOff}
          onPressedChange={phone.toggleMute}
        >
          {microphoneOff || phone.muted ? (
            <MicOff aria-hidden="true" className="size-[18px]" />
          ) : microphone === undefined ? (
            <Mic aria-hidden="true" className="size-[18px]" />
          ) : (
            <MicrophoneFill level={micLevel} />
          )}
        </Toggle>
        {microphone === undefined ? null : (
          <MicrophoneLevel level={micLevel} label={labels.microphoneLevel} />
        )}
        {volumeTucked ? (
          <motion.div
            className="shrink-0"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={foldMotion}
          >
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  className={cn(styles.key, 'size-12 rounded-xl text-foreground')}
                  aria-label={labels.volume}
                >
                  {soundMuted ? (
                    <VolumeX aria-hidden="true" className="size-[18px]" />
                  ) : (
                    <Volume2 aria-hidden="true" className="size-[18px]" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                ref={containTouch}
                align="end"
                data-phone-theme={look.theme}
                className={cn(popup, 'w-72 rounded-xl p-2.5')}
              >
                {volumeControl}
              </PopoverContent>
            </Popover>
          </motion.div>
        ) : null}
      </motion.div>

      {volumeTucked ? null : (
        <div className={cn(styles.divider, 'col-span-full mt-3.5 border-t pt-3')}>
          {volumeControl}
        </div>
      )}
    </div>
  );
  const recentCalls = (fill: boolean) => (
    <CallHistory
      calls={history.calls}
      canCall={idle}
      onRedial={redial}
      onDrawerChange={setLogId}
      recordings={history.recordings}
      fill={fill}
      labels={labels}
    />
  );
  return (
    <PhoneThemeContext.Provider value={look.theme}>
      <MotionConfig reducedMotion="user">
        {/* re-resizable sizes the window: from its top and left edges and top-left corner, since
          it sits in the bottom-right corner. Without a size of the visitor's, it keeps its own. */}
        <Resizable
          as="section"
          ref={(made: Resizable | null) => {
            panel.current = made?.resizable ?? null;
          }}
          size={{
            width: phoneScreen
              ? 'auto'
              : shownSize !== undefined
                ? `${shownSize.width}px`
                : // In pixels while it can be resized: re-resizable can't measure from min().
                  resizable && typeof window !== 'undefined'
                  ? `${Math.min(logOpen ? 560 : 360, window.innerWidth - 32)}px`
                  : logOpen
                    ? 'min(560px, calc(100vw - 2rem))'
                    : 'min(360px, calc(100vw - 2rem))',
            height: shownSize === undefined ? 'auto' : `${shownSize.height}px`,
          }}
          // A window pinned to its corner can't move, so only the edges facing away from the
          // corner take a drag; a detached one takes all of them.
          enable={resizable && open ? (movable ? allEdges : cornerEdges) : false}
          {...(resizable ? { minWidth: minPhoneSize.width, minHeight: minPhoneSize.height } : {})}
          // re-resizable writes its own limits over the style's, and measures from them during a
          // drag, which it can't do from calc(): pixels while it can be resized.
          {...(resizable
            ? { maxWidth: room().width, maxHeight: room().height }
            : {
                // On a phone's screen the window is a sheet from edge to edge.
                maxWidth: phoneScreen ? '100vw' : 'calc(100vw - 2rem)',
                maxHeight: String(position.maxHeight ?? 'none'),
              })}
          // The size is the app's, so each step of a drag sets it; the end keeps it.
          onResizeStart={() => {
            const element = panel.current;
            if (element === null) return;
            dragStart.current = { width: element.offsetWidth, height: element.offsetHeight };
            dragFrom.current = element.getBoundingClientRect();
            // The drag moves the window itself (dragShift), so it isn't kept on screen too.
            move.hold(true);
          }}
          onResize={(_event, direction, _element, delta) => {
            const next = dragged(direction, delta);
            setDragSize(next);
            if (movable) setDragShift(edgeShift(direction, dragStart.current, next));
          }}
          onResizeStop={(_event, direction, _element, delta) => {
            const next = dragged(direction, delta);
            setDragSize(undefined);
            setDragShift({ x: 0, y: 0 });
            move.hold(false);
            move.nudge(edgeShift(direction, dragStart.current, next));
            setSize(next);
          }}
          // Inside the window, whose overflow and rounded corners would clip handles that hang
          // over its edges as re-resizable places them.
          handleStyles={edgeHandles}
          handleComponent={{
            // No icon: every edge and corner takes a drag. The corner is a button for the keyboard,
            // seen only when it has the focus.
            topLeft: (
              <button
                type="button"
                aria-label={labels.resizeHandle}
                className={cn(styles.resizeHandle, 'block size-full cursor-nwse-resize rounded-md')}
                onKeyDown={onResizeKey}
              />
            ),
          }}
          {...sectionProps}
          style={{ ...position, ...lookStyle, position: 'fixed' }}
          className={cn(
            styles.theme,
            styles.panel,
            // Never a scroll bar: the controls fold to fit instead (see useFitLevel).
            'fixed z-40 flex-col overflow-hidden text-[15px] outline-none',
            phoneScreen ? 'inset-x-0 bottom-0 rounded-t-[20px] border-b-0' : 'rounded-[20px]',
            closing && 'pointer-events-none',
            // While a dialog hides the page's scroll bar, keep the window where it was.
            'width-before-scroll-bar',
            // The hidden attribute hides it only without a display class.
            open && 'flex',
          )}
        >
          <div
            {...(movable ? move.dragHandlers : {})}
            className={cn(
              styles.divider,
              'flex items-center gap-1 border-b py-2.5 pr-2.5 pl-[18px]',
              movable && 'cursor-move touch-none select-none',
            )}
          >
            <h2 id={headingId} className="m-0 min-w-0 flex-1 truncate text-base font-semibold">
              {title}
            </h2>
            {movable ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-move=""
                className="size-9 cursor-move rounded-[9px] text-muted-foreground"
                aria-label={labels.move}
                onKeyDown={move.onHandleKeyDown}
              >
                <Grip aria-hidden="true" />
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={menuButton}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-[9px] text-muted-foreground hover:text-foreground"
                  aria-label={labels.menu}
                >
                  <Settings aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                data-phone-theme={look.theme}
                className={cn(popup, 'min-w-44 rounded-[10px] p-1.5')}
              >
                <DropdownMenuItem
                  onSelect={() => {
                    setSettingsTab('window');
                    setDialog('settings');
                  }}
                >
                  {labels.settings}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('help')}>
                  {labels.help}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('about')}>
                  {labels.about}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 rounded-[9px] text-muted-foreground hover:text-foreground"
              aria-label={labels.minimize}
              aria-controls={panelId}
              aria-expanded={open}
              onClick={minimize}
            >
              <Minus aria-hidden="true" />
            </Button>
          </div>

          {safariNotice ? (
            <div className="px-3 pt-3">
              <SafariNotice
                labels={labels}
                onClose={() => {
                  setSafariNoticeClosed(true);
                  // Its button is gone, so keep the focus, and the phone's keys, in the window.
                  panel.current?.focus({ preventScroll: true });
                }}
              />
            </div>
          ) : null}
          {alertTrouble === undefined ? null : (
            <div className="px-3 pt-3">
              <MicrophoneAlert
                trouble={alertTrouble}
                unblocking={askMicrophone && microphoneTrouble === undefined}
                devices={devices}
                labels={labels}
                onDone={() => {
                  setFixed(state);
                  setAskMicrophone(false);
                }}
              />
            </div>
          )}
          {problem === undefined ? null : (
            <div className="px-3 pt-3">
              <div
                role="alert"
                className={cn(
                  styles.banner,
                  'flex flex-col gap-2 rounded-xl px-3.5 py-2.5 text-[0.92rem] leading-snug',
                  'animate-in fade-in-0 slide-in-from-top-5 duration-300 motion-reduce:animate-none',
                  '[&_a]:text-(--phone-banner-link) [&_a]:underline',
                )}
              >
                <p className="m-0">{outcomeText(problem, labels)}</p>
                {problemHelp?.[problem.problem]}
              </div>
            </div>
          )}

          <form
            className={cn(
              'flex flex-col gap-3.5 px-4 pt-3.5 pb-3',
              // Folded all the way and still too tall, the recent calls give way and scroll.
              split ? 'min-h-0 flex-1' : beside && 'min-h-0',
            )}
            onSubmit={onSubmit}
          >
            {split ? (
              // With a height of the visitor's, a separator shares it between the controls and
              // the recent calls (shadcn's Resizable, which takes the arrow keys too).
              <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1">
                <ResizablePanel defaultSize="55" minSize={controlsFloor} className="flex flex-col">
                  <div ref={controlsBox} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    {controls}
                  </div>
                </ResizablePanel>
                <ResizableHandle
                  withHandle
                  aria-label={labels.splitHandle}
                  className={styles.splitHandle}
                />
                <ResizablePanel minSize={96} className="flex flex-col">
                  <div className="flex min-h-0 flex-1 flex-col pt-3">{recentCalls(true)}</div>
                </ResizablePanel>
              </ResizablePanelGroup>
            ) : (
              <>
                {controls}
                {history.calls.length === 0 ? null : (
                  <div className={cn(styles.divider, 'flex min-h-0 flex-col border-t pt-3')}>
                    {recentCalls(false)}
                  </div>
                )}
              </>
            )}
          </form>

          {footer === undefined ? null : (
            // A slim bar along the window's bottom, like the title bar along its top.
            <div
              className={cn(
                styles.divider,
                'shrink-0 border-t px-4 py-1.5 text-xs leading-snug text-muted-foreground',
                '[&_a]:text-foreground [&_a]:underline',
              )}
            >
              {footer}
            </div>
          )}
        </Resizable>

        <div
          ref={corner}
          // While a dialog hides the page's scroll bar, keep the button where it was.
          className="width-before-scroll-bar fixed z-40"
          style={{
            right: 'max(1rem, env(safe-area-inset-right))',
            bottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
        >
          <PhoneLauncher
            ref={launcher}
            hidden={open}
            onOpen={expand}
            controls={panelId}
            callSeconds={inCall && !open ? seconds : undefined}
            busy={!idle}
            problem={microphoneTrouble !== undefined || problem !== undefined}
            labels={labels}
          />
        </div>

        <Dialog
          open={dialog !== undefined}
          onOpenChange={(next) => {
            if (next) return;
            setDialog(undefined);
            setSettingsAllow(undefined);
          }}
        >
          <DialogContent
            data-phone-theme={look.theme}
            style={lookStyle}
            // The menu item that opened it is gone, so focus would fall to the page and the
            // phone's keys would stop working: the menu's button takes it.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              menuButton.current?.focus({ preventScroll: true });
            }}
            // On a short screen the part below the heading scrolls; the close button stays put.
            className={cn(
              popup,
              'max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] rounded-2xl text-[15px]',
            )}
          >
            <DialogHeader>
              {/* m-0: the site's h2 margin would push the content down. Settings shows its gear
                instead, at the start of its menu. */}
              <DialogTitle className={cn('m-0', dialog === 'settings' && 'sr-only')}>
                {dialog === 'about'
                  ? labels.about
                  : dialog === 'help'
                    ? labels.help
                    : labels.settings}
              </DialogTitle>
              <DialogDescription className="sr-only">{title}</DialogDescription>
              {dialog === 'settings' ? (
                <PillNav
                  ariaLabel={labels.settingsSections}
                  logo={<Settings aria-hidden="true" />}
                  logoAlt={labels.settings}
                  logoSpin={false}
                  items={settingsTabs.map((tab) => ({ label: labels.settingsTabNames[tab] }))}
                  activeIndex={settingsTabs.indexOf(settingsTab)}
                  onItemClick={(_item, index) => setSettingsTab(settingsTabs[index] ?? 'window')}
                  theme={look.theme === 'light' ? 'light' : 'dark'}
                  size="sm"
                  itemStyle="plain"
                  hoverEffect="glide"
                  indicator="dot"
                  layout="split"
                  surface="glass"
                  bounce={0.5}
                  stretch={0.5}
                  collapse="auto"
                  intro={false}
                  className="mr-8 self-start"
                />
              ) : null}
            </DialogHeader>
            {/* The margin and padding cancel out: they leave room for focus rings. */}
            <div className="-m-1.5 overflow-x-hidden overflow-y-auto p-1.5">
              {dialog === 'about' ? (
                <div className="flex flex-col gap-3 text-sm [&_a]:underline">
                  {about}
                  {footer}
                </div>
              ) : dialog === 'help' ? (
                <div className="flex flex-col gap-3 text-sm [&_a]:underline">
                  {help}
                  <h3 className="m-0 text-base font-semibold">{labels.microphoneHelp}</h3>
                  <p className="m-0">
                    {labels.microphoneHelpText}{' '}
                    <Button
                      type="button"
                      variant="link"
                      className="inline h-auto min-h-0 p-0 align-baseline text-[length:inherit] leading-[inherit] text-foreground underline"
                      onClick={() => {
                        setSettingsTab('audio');
                        setDialog('settings');
                      }}
                    >
                      {labels.openMicrophoneSetting}
                    </Button>
                    .
                  </p>
                  <UnblockSteps />
                </div>
              ) : (
                <>
                  {/* The panels share one grid cell and the hidden ones keep their space, so the
                  dialog is as tall as the tallest and the menu never moves. */}
                  <div className="grid min-w-0 overflow-x-clip [overflow-clip-margin:6px]">
                    <section
                      aria-label={labels.settingsTabNames.window}
                      inert={settingsTab !== 'window'}
                      data-shown={settingsTab === 'window' ? '' : undefined}
                      style={slideFrom('window')}
                      className={cn(tabPanel, styles.settingsPanel)}
                    >
                      <SettingsGroup title={labels.windowGroup}>
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-3">
                            <Checkbox
                              id={`${panelId}-movable`}
                              checked={movable}
                              disabled={phoneScreen}
                              aria-describedby={phoneScreen ? movableNoteId : undefined}
                              onCheckedChange={(checked) => setMovable(checked === true)}
                            />
                            <Label
                              htmlFor={`${panelId}-movable`}
                              className="peer-disabled:opacity-60"
                            >
                              {labels.movable}
                            </Label>
                          </div>
                          {phoneScreen ? (
                            <p
                              id={movableNoteId}
                              className="m-0 pl-7 text-sm text-muted-foreground"
                            >
                              {labels.movableOnPhones}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-3">
                          <Checkbox
                            id={`${panelId}-resizable`}
                            checked={resizable}
                            disabled={phoneScreen}
                            aria-describedby={phoneScreen ? movableNoteId : undefined}
                            // Turned off, the window keeps the size it has.
                            onCheckedChange={(checked) => setResizable(checked === true)}
                          />
                          <Label
                            htmlFor={`${panelId}-resizable`}
                            className="peer-disabled:opacity-60"
                          >
                            {labels.resizable}
                          </Label>
                        </div>
                        <ThemeField look={look} onChange={changeLook} labels={labels} />
                      </SettingsGroup>
                      <SettingsGroup title={labels.logGroup}>
                        <LogSizeField look={look} onChange={changeLook} labels={labels} />
                      </SettingsGroup>
                    </section>
                    <section
                      aria-label={labels.settingsTabNames.audio}
                      inert={settingsTab !== 'audio'}
                      data-shown={settingsTab === 'audio' ? '' : undefined}
                      style={slideFrom('audio')}
                      className={cn(tabPanel, styles.settingsPanel)}
                    >
                      <SettingsGroup title={labels.audioSettings}>
                        <div className="flex items-center gap-3">
                          <Checkbox
                            id={`${panelId}-microphone`}
                            checked={usesMicrophone}
                            onCheckedChange={(checked) => {
                              if (checked !== true) {
                                setSettingsAllow(undefined);
                                setMicrophoneWanted(false);
                                return;
                              }
                              void turnOnMicrophone().then(setSettingsAllow);
                            }}
                          />
                          <Label htmlFor={`${panelId}-microphone`}>{labels.useMicrophone}</Label>
                        </div>
                        {settingsAllow === undefined || settingsAllow === 'granted' ? null : (
                          <div role="alert" className="flex flex-col gap-2 text-sm">
                            <p className="m-0">{labels.problems[settingsAllow]}</p>
                            {settingsAllow === 'microphone-blocked' ? <UnblockSteps /> : null}
                          </div>
                        )}
                        {/* Off, the lists stay in place but disabled, so the dialog keeps its size. */}
                        {!usesMicrophone || devices.listed ? (
                          <DevicePicker
                            devices={devices}
                            callMicrophone={microphone}
                            disabled={!usesMicrophone}
                            shown={settingsTab === 'audio'}
                            labels={labels}
                          />
                        ) : (
                          // The browser names its devices only once the microphone is allowed.
                          <Button
                            type="button"
                            className={cn(styles.askButton, 'h-10 rounded-lg font-semibold')}
                            onClick={() => void devices.allow().then(setSettingsAllow)}
                          >
                            {labels.allowMicrophone}
                          </Button>
                        )}
                      </SettingsGroup>
                      <SettingsGroup title={labels.recordingSettings}>
                        <RecordingFields
                          settings={recordingSettings}
                          onChange={changeRecording}
                          labels={labels}
                        />
                      </SettingsGroup>
                    </section>
                    <section
                      aria-label={labels.settingsTabNames.apps}
                      inert={settingsTab !== 'apps'}
                      data-shown={settingsTab === 'apps' ? '' : undefined}
                      style={slideFrom('apps')}
                      className={cn(tabPanel, styles.settingsPanel)}
                    >
                      <SettingsGroup title={labels.callReturn}>
                        <div className="flex flex-col gap-1">
                          <span className="flex items-center gap-1.5">
                            <label htmlFor={`${panelId}-call-return`}>
                              {labels.callReturnDelay}
                            </label>
                          </span>
                          <NativeSelect
                            id={`${panelId}-call-return`}
                            className={cn(styles.well, 'h-10 rounded-lg border-0 text-[0.95rem]')}
                            value={String(callReturnDelay)}
                            onChange={(event) => setCallReturnDelay(Number(event.target.value))}
                          >
                            {callReturnDelays.map((seconds) => (
                              <NativeSelectOption key={seconds} value={String(seconds)}>
                                {labels.secondsLong(seconds)}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </div>
                      </SettingsGroup>
                    </section>
                  </div>
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* The far end's audio. No controls: the phone's own buttons and slider are the controls. */}
        <audio ref={audio} autoPlay hidden />
      </MotionConfig>
    </PhoneThemeContext.Provider>
  );
}
