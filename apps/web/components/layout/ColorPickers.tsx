'use client';

/**
 * The header's background color picker, built on the vanilla-colorful web components, and the
 * light/dark mode toggle beside it. The background is a radial gradient, so its button opens
 * two pickers: the color at the center of the glow and the color at the edge, with the page
 * blending between them. The company boxes take the center color.
 *
 * Each mode keeps its own picked colors. A gradient picked in one mode carries over to the
 * other with its ends swapped and each turned into its light or dark counterpart (same hue,
 * lightness flipped), so the center stays the brighter end in both modes, until colors are
 * picked there too.
 *
 * @packageDocumentation
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Moon, Pipette, RotateCcw, Sun } from 'lucide-react';
import { Switch as SwitchPrimitive } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { flipLightness, paletteFor, parseHex, textTokens, toHex, type Token } from '@/lib/contrast';
import {
  applyGlow,
  clampGlow,
  defaultGlow,
  glowKey,
  glowSizeRange,
  isDefaultGlow,
  parseGlow,
  type Glow,
} from '@/lib/glow';

/** One color a visitor can change: the CSS variable it sets and how it is labeled. */
export interface ColorTarget {
  /** Short id, used in the storage key. */
  id: string;
  /** The color's full name, for its hex field and its picker. */
  label: string;
  /** The heading over its picker when a panel holds more than one, such as "Center". */
  part?: string;
  /** The CSS custom property on <html> that the color sets. */
  variable: `--${string}`;
}

/** Every color a visitor can change: the backdrop's two ends. */
export const colorTargets: readonly ColorTarget[] = [
  { id: 'background', label: 'Background center color', part: 'Center', variable: '--paper' },
  {
    id: 'background-edge',
    label: 'Background edge color',
    part: 'Edge',
    variable: '--paper-edge',
  },
];

/** One header button and the colors its panel changes. */
export interface ColorGroup {
  /** Short id, used in the swatch's shape class. */
  id: string;
  /** The button's and the panel's accessible name. */
  label: string;
  /** The colors, in the order their pickers appear. */
  targets: readonly ColorTarget[];
}

/** The color button in the header: the background, with its two colors. */
export const colorGroups: readonly ColorGroup[] = [
  { id: 'background', label: 'Background color', targets: colorTargets },
];

/** Company box colors kept by an earlier version, which had a picker for them. */
const retiredKeys = ['card', 'card:light', 'card:dark'].map((key) => `portfolio:color:${key}`);

/** Light or dark mode. */
export type Theme = 'light' | 'dark';

/** Where the visitor's light or dark choice is kept, in localStorage. */
export const themeKey = 'portfolio:theme';

/**
 * Where a color picked in one mode is kept between visits, in localStorage.
 *
 * @param target - The color.
 * @param theme - The mode it was picked in.
 * @returns The storage key.
 */
export function storageKey(target: ColorTarget, theme: Theme): string {
  return `portfolio:color:${target.id}:${theme}`;
}

/** The key used before each mode had its own colors. Read once, then moved. */
function legacyKey(target: ColorTarget): string {
  return `portfolio:color:${target.id}`;
}

const hexPattern = /^#[0-9a-f]{6}$/i;
const themeEvent = 'portfolio:theme-change';

function opposite(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be full or blocked; the choice still applies for this visit.
  }
}

/**
 * The mode in use: the visitor's choice from the toggle, or else the system setting.
 *
 * @returns Light or dark.
 */
export function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === 'light' || chosen === 'dark') return chosen;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * The color a target shows in a mode: the one picked in that mode, else the counterpart of the
 * other end picked in the other mode, else null for the stylesheet's own color. Flipping
 * lightness turns the brighter end into the darker one, so the ends also swap: a light mode
 * center and edge become the dark mode edge and center, and the glow stays the bright end.
 *
 * @param target - The color.
 * @param theme - The mode.
 * @returns A six-digit hex color, or null.
 */
export function colorFor(target: ColorTarget, theme: Theme): string | null {
  const own = readStored(storageKey(target, theme));
  if (own && hexPattern.test(own)) return own;
  const otherEnd = colorTargets.find((t) => t !== target) ?? target;
  const other = parseHex(readStored(storageKey(otherEnd, opposite(theme))) ?? '');
  return other ? toHex(flipLightness(other)) : null;
}

/**
 * Sets each target's color for the current mode on <html> (or removes it, for the
 * stylesheet's color), then makes the text readable on it. Each end of the backdrop's gradient
 * keeps its own color: picking one never moves the other. The page text follows the edge and
 * the box text the center, so each end only has to suit its own text.
 */
export function applyColors(): void {
  const theme = currentTheme();
  const colors = new Map(colorTargets.map((target) => [target, colorFor(target, theme)]));
  for (const [target, color] of colors) {
    if (color) document.documentElement.style.setProperty(target.variable, color);
    else document.documentElement.style.removeProperty(target.variable);
  }
  applyGlow(document.documentElement, parseGlow(readStored(glowKey)));
  applyContrast();
}

/**
 * Saves the glow's center and size (or forgets them, for the stylesheet's) and shows them.
 *
 * @param glow - The new glow.
 */
function saveGlow(glow: Glow): void {
  writeStored(glowKey, isDefaultGlow(glow) ? null : JSON.stringify(glow));
  applyGlow(document.documentElement, glow);
}

/** Moves colors saved under the old single key to the mode they read as. */
function migrateLegacyColors(): void {
  for (const target of colorTargets) {
    const legacy = parseHex(readStored(legacyKey(target)) ?? '');
    if (!legacy) continue;
    const key = storageKey(target, paletteFor(legacy).scheme);
    if (readStored(key) === null) writeStored(key, toHex(legacy));
    writeStored(legacyKey(target), null);
  }
  for (const key of retiredKeys) writeStored(key, null);
}

/** Every token the background sets, and the ones the company boxes set for their own text. */
const pageTokens: readonly Token[] = [...textTokens, 'surface', 'rule', 'signal-wash'];
const cardTokens: readonly Token[] = [...textTokens, 'rule'];

/**
 * Keeps all text readable after a color change. With no picked colors it removes every
 * override, so the stylesheet's light and dark designs apply. A picked background color (either
 * end of the gradient) sets two palettes. The page's text follows the edge color, which fills
 * most of the window: the page switches to the light or dark palette, whichever reads better
 * on the edge, and each text color moves only as far as it must to reach 4.5:1 on it. The
 * company boxes are painted with the center color, so their text follows the center alone, as
 * `--card-*` variables.
 */
export function applyContrast(): void {
  const root = document.documentElement;
  for (const token of pageTokens) root.style.removeProperty(`--${token}`);
  for (const token of cardTokens) root.style.removeProperty(`--card-${token}`);
  root.style.removeProperty('color-scheme');

  // An end that was not picked is the stylesheet's, read back from the page.
  const paper = parseHex(root.style.getPropertyValue('--paper'));
  const edge = parseHex(root.style.getPropertyValue('--paper-edge'));
  if (paper || edge) {
    // If the stylesheet's end cannot be read, the picked end stands for both.
    const center = paper ?? parseHex(currentColor('--paper')) ?? edge!;
    const outer = edge ?? parseHex(currentColor('--paper-edge')) ?? center;
    const { scheme, palette } = paletteFor(outer);
    for (const token of pageTokens) root.style.setProperty(`--${token}`, palette[token]);
    root.style.setProperty('color-scheme', scheme);

    const box = paletteFor(center).palette;
    for (const token of cardTokens) root.style.setProperty(`--card-${token}`, box[token]);
  }
}

/**
 * The mode switch and the background picker, side by side, for the header. Loads the vanilla-colorful elements once the
 * page is running (they need `window`), so they are ready before the first panel opens.
 */
export function ColorPickers() {
  useEffect(() => {
    void import('vanilla-colorful/hex-color-picker.js');
    void import('vanilla-colorful/hex-input.js');
  }, []);

  // Apply the mode and colors saved on an earlier visit, and redo them when the system
  // switches between light and dark (which matters when the visitor has not chosen a mode).
  useEffect(() => {
    const saved = readStored(themeKey);
    if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
    migrateLegacyColors();
    applyColors();
    // The switch was drawn for the system's mode; tell it about the saved one.
    window.dispatchEvent(new Event(themeEvent));
    const scheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      applyColors();
      window.dispatchEvent(new Event(themeEvent));
    };
    scheme?.addEventListener('change', onSystemChange);
    return () => scheme?.removeEventListener('change', onSystemChange);
  }, []);

  return (
    <div className="color-pickers">
      <ThemeToggle />
      {colorGroups.map((group) => (
        <ColorPicker key={group.id} group={group} />
      ))}
    </div>
  );
}

function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener(themeEvent, onChange);
  return () => window.removeEventListener(themeEvent, onChange);
}

/**
 * The light/dark mode switch: a left-right switch (sun on the left, moon on the right) that is
 * on in dark mode. Switching mode keeps the visitor's picked colors (see the file summary) and
 * is remembered in localStorage. Until it is first used, the page follows the system setting.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => 'light' as const);
  const dark = theme === 'dark';

  function toggle() {
    const next = opposite(currentTheme());
    document.documentElement.dataset.theme = next;
    writeStored(themeKey, next);
    applyColors();
    window.dispatchEvent(new Event(themeEvent));
  }

  return (
    <SwitchPrimitive.Root
      className="theme-switch"
      aria-label="Dark mode"
      checked={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onCheckedChange={toggle}
    >
      <Sun className="theme-switch-sun" aria-hidden="true" />
      <Moon className="theme-switch-moon" aria-hidden="true" />
      <SwitchPrimitive.Thumb className="theme-switch-knob" />
    </SwitchPrimitive.Root>
  );
}

/**
 * A swatch button showing the current color (for the background, its gradient), with an
 * eye-dropper on it. Pressing it opens a small panel with a vanilla-colorful picker and a hex
 * field for each of the group's colors, a pad to move the glow's center, a radius slider, and a
 * small reset
 * icon in its top-right corner. A choice applies at once, as
 * the CSS variable on <html>, and is remembered in localStorage for the current mode. Escape
 * or a click outside closes the panel.
 */
function ColorPicker({ group }: { group: ColorGroup }) {
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [glow, setGlow] = useState<Glow>(defaultGlow);

  const readColors = useCallback(
    () => Object.fromEntries(group.targets.map((t) => [t.id, currentColor(t.variable)] as const)),
    [group],
  );

  const apply = useCallback(
    (target: ColorTarget, value: string) => {
      writeStored(storageKey(target, currentTheme()), value);
      applyColors();
      setColors(readColors());
    },
    [readColors],
  );

  function onOpenChange(next: boolean) {
    if (next) {
      setColors(readColors());
      setGlow(parseGlow(readStored(glowKey)));
    }
    setOpen(next);
  }

  // While a drag is under way the glow is only shown; it is saved once, when the drag ends, so
  // a drag does not write to storage on every move.
  const moveGlow = useCallback((next: Glow, save = true) => {
    const glow = clampGlow(next);
    if (save) saveGlow(glow);
    else applyGlow(document.documentElement, glow);
    setGlow(glow);
  }, []);

  function reset() {
    // Reset clears the group's colors in both modes, so the other mode's pick does not carry
    // back, and puts the glow back where the stylesheet draws it.
    for (const target of group.targets) {
      writeStored(storageKey(target, 'light'), null);
      writeStored(storageKey(target, 'dark'), null);
    }
    writeStored(glowKey, null);
    applyColors();
    setColors(readColors());
    setGlow({ ...defaultGlow });
  }

  // The swatch paints the variables themselves, so it always shows the live colors.
  const [first, second] = group.targets;
  const swatch =
    second && first
      ? `radial-gradient(circle at 50% 25%, var(${first.variable}) 15%, var(${second.variable}) 90%)`
      : `var(${first?.variable ?? '--paper'})`;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="swatch-button rounded-full"
          aria-label={group.label}
          title={group.label}
        >
          {/* The eye-dropper on the swatch takes the text color that goes with it. */}
          <span className={`swatch swatch-${group.id}`} style={{ background: swatch }}>
            <Pipette aria-hidden="true" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="color-panel relative max-h-[min(calc(100dvh-4.5rem),var(--radix-popover-content-available-height))] w-auto max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl p-4 pr-13 shadow-xl max-[30rem]:w-[calc(100vw-2rem)] max-[30rem]:max-w-88 max-[30rem]:pt-12 max-[30rem]:pr-4"
        aria-label={group.label}
      >
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2 size-8 rounded-full text-muted-foreground after:absolute after:-inset-1.5 after:content-[''] hover:text-foreground [&_svg:not([class*='size-'])]:size-[1.1rem]"
          aria-label="Reset colors"
          title="Reset colors"
          onClick={reset}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
        <div className="color-panel-stops">
          {group.targets.map((target) => (
            <ColorStop
              key={target.id}
              target={target}
              color={colors[target.id] ?? null}
              onPick={apply}
              {...(group.targets.length > 1 && target.part ? { heading: target.part } : {})}
            />
          ))}
        </div>
        <GlowCenter glow={glow} onMove={moveGlow} />
        <GlowRadius glow={glow} onChange={moveGlow} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * One color in a panel: an optional heading (such as "Center"), the picker, the hex field and,
 * where the browser has one, an eyedropper. The picker and the field report a change through
 * `color-changed`; only six-digit hex values apply.
 */
function ColorStop({
  target,
  color,
  heading,
  onPick,
}: {
  target: ColorTarget;
  color: string | null;
  heading?: string;
  onPick: (target: ColorTarget, value: string) => void;
}) {
  const picker = useRef<HTMLElement>(null);
  const input = useRef<HTMLElement>(null);

  useEffect(() => {
    const elements = [picker.current, input.current].filter(
      (element): element is HTMLElement => element !== null,
    );
    const onChange = (event: Event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      if (hexPattern.test(value)) onPick(target, value);
    };
    for (const element of elements) element.addEventListener('color-changed', onChange);
    return () => {
      for (const element of elements) element.removeEventListener('color-changed', onChange);
    };
  }, [target, onPick]);

  const headingId = useId();
  return (
    <div
      className="color-stop"
      {...(heading ? { role: 'group', 'aria-labelledby': headingId } : {})}
    >
      {heading ? (
        <p className="color-stop-heading" id={headingId}>
          {heading}
        </p>
      ) : null}
      <hex-color-picker ref={picker} color={color ?? undefined} />
      <div className="color-stop-value">
        <hex-input ref={input} color={color ?? undefined} prefixed>
          <input aria-label={`${target.label}, hex value`} spellCheck={false} />
        </hex-input>
        <EyeDropperButton
          label={`Pick ${target.label.toLowerCase()} from the screen`}
          onPick={(value) => onPick(target, value)}
        />
      </div>
    </div>
  );
}

/** The part of the browser's EyeDropper API used here; TypeScript's DOM types leave it out. */
type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

/**
 * Takes a color from anywhere on the screen with the browser's own eyedropper, which follows the
 * pointer with a round magnifier. Firefox and Safari have none, and there is no other way to
 * read the screen, so there the button is left out.
 */
function EyeDropperButton({ label, onPick }: { label: string; onPick: (value: string) => void }) {
  const { EyeDropper } = window as { EyeDropper?: EyeDropperConstructor };
  if (EyeDropper === undefined) return null;

  async function pick(Dropper: EyeDropperConstructor) {
    try {
      const { sRGBHex } = await new Dropper().open();
      if (hexPattern.test(sRGBHex)) onPick(sRGBHex.toLowerCase());
    } catch {
      // Escape cancels the pick, which rejects; the color stays as it was.
    }
  }

  return (
    <Button
      variant="outline"
      size="icon"
      className="h-11 w-11 shrink-0 border-border text-foreground max-[30rem]:w-8"
      aria-label={label}
      title={label}
      onClick={() => void pick(EyeDropper)}
    >
      <Pipette aria-hidden="true" />
    </Button>
  );
}

/** How far one arrow key press moves the glow's center, in percent; ten times that with Shift. */
const glowStep = 2;

/**
 * A small picture of the page's backdrop with a handle on the glow's center. Drag the handle,
 * or press anywhere on the picture, to move the center there; with the keyboard, the arrow
 * keys move it (Shift for bigger steps) and Home puts it back. It is one slider with two
 * values, so a screen reader hears both, as "10% across, 30% down". A drag shows the glow as it
 * goes and saves it when it ends.
 */
function GlowCenter({
  glow,
  onMove,
}: {
  glow: Glow;
  onMove: (glow: Glow, save?: boolean) => void;
}) {
  const pad = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  // The glow as the drag last left it, which the save at the end of the drag uses.
  const latest = useRef(glow);
  const labelId = useId();

  function moveTo(event: React.PointerEvent<HTMLDivElement>) {
    const box = pad.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    const next = {
      ...latest.current,
      x: ((event.clientX - box.left) / box.width) * 100,
      y: ((event.clientY - box.top) / box.height) * 100,
    };
    latest.current = next;
    onMove(next, false);
  }

  function endDrag() {
    if (!dragging.current) return;
    dragging.current = false;
    onMove(latest.current);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? glowStep * 10 : glowStep;
    const moves: Record<string, Partial<Glow>> = {
      ArrowLeft: { x: glow.x - step },
      ArrowRight: { x: glow.x + step },
      ArrowUp: { y: glow.y - step },
      ArrowDown: { y: glow.y + step },
      Home: { x: defaultGlow.x, y: defaultGlow.y },
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    onMove({ ...glow, ...move });
  }

  return (
    <div className="glow-control">
      <p className="color-stop-heading" id={labelId}>
        Glow center
      </p>
      <div
        ref={pad}
        className="glow-pad"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={glow.x}
        aria-valuetext={`${glow.x}% across, ${glow.y}% down`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          dragging.current = true;
          latest.current = glow;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          moveTo(event);
        }}
        onPointerMove={(event) => {
          if (dragging.current) moveTo(event);
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <span className="glow-handle" style={{ left: `${glow.x}%`, top: `${glow.y}%` }} />
      </div>
    </div>
  );
}

/**
 * A slider for the glow's radius, from half to twice the stylesheet's, in steps of 5%. The
 * gradient grows from its center, so a bigger radius spreads the center color further.
 */
function GlowRadius({ glow, onChange }: { glow: Glow; onChange: (glow: Glow) => void }) {
  const id = useId();
  const percent = Math.round(glow.size * 100);
  return (
    <div className="glow-control glow-radius">
      <label className="color-stop-heading" htmlFor={id}>
        Radius
      </label>
      <input
        id={id}
        type="range"
        min={glowSizeRange.min * 100}
        max={glowSizeRange.max * 100}
        step={5}
        value={percent}
        aria-valuetext={`${percent}%`}
        onChange={(event) => onChange({ ...glow, size: Number(event.target.value) / 100 })}
      />
      <output htmlFor={id} className="glow-radius-value">
        {percent}%
      </output>
    </div>
  );
}

/** The variable's current value on <html>, as the stylesheet resolves it. */
function currentColor(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}
