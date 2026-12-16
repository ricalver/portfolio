'use client';

/**
 * Header colour pickers for the page background and the company boxes, built on the
 * vanilla-colorful web components, and the light/dark mode toggle beside them. The background
 * is a radial gradient, so its button opens two pickers: the colour at the centre of the glow
 * and the colour at the edge, with the page blending between them.
 *
 * Each mode keeps its own picked colours. A colour picked in one mode carries over to the
 * other as its light or dark counterpart (same hue, lightness flipped) until a colour is
 * picked there too.
 *
 * @packageDocumentation
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import {
  flipLightness,
  gradientPartner,
  paletteFor,
  paletteForGradient,
  parseHex,
  textTokens,
  toHex,
  type Token,
} from '@/lib/contrast';

/** One colour a visitor can change: the CSS variable it sets and how it is labelled. */
export interface ColorTarget {
  /** Short id, used in the storage key. */
  id: string;
  /** The colour's full name, for its hex field and its picker. */
  label: string;
  /** The heading over its picker when a panel holds more than one, such as "Centre". */
  part?: string;
  /** The CSS custom property on <html> that the colour sets. */
  variable: `--${string}`;
}

/** Every colour a visitor can change: the backdrop's two ends and the company boxes. */
export const colorTargets: readonly ColorTarget[] = [
  { id: 'background', label: 'Background centre colour', part: 'Centre', variable: '--paper' },
  {
    id: 'background-edge',
    label: 'Background edge colour',
    part: 'Edge',
    variable: '--paper-edge',
  },
  { id: 'card', label: 'Company box colour', variable: '--card' },
];

/** One header button and the colours its panel changes. */
export interface ColorGroup {
  /** Short id, used in the swatch's shape class. */
  id: string;
  /** The button's and the panel's accessible name. */
  label: string;
  /** The colours, in the order their pickers appear. */
  targets: readonly ColorTarget[];
}

/** The two buttons in the header: the background (two colours) and the company boxes. */
export const colorGroups: readonly ColorGroup[] = [
  { id: 'background', label: 'Background colour', targets: colorTargets.slice(0, 2) },
  { id: 'card', label: 'Company box colour', targets: colorTargets.slice(2) },
];

/** Light or dark mode. */
export type Theme = 'light' | 'dark';

/** Where the visitor's light or dark choice is kept, in localStorage. */
export const themeKey = 'portfolio:theme';

/**
 * Where a colour picked in one mode is kept between visits, in localStorage.
 *
 * @param target - The colour.
 * @param theme - The mode it was picked in.
 * @returns The storage key.
 */
export function storageKey(target: ColorTarget, theme: Theme): string {
  return `portfolio:color:${target.id}:${theme}`;
}

/** The key used before each mode had its own colours. Read once, then moved. */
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
 * The colour a target shows in a mode: the one picked in that mode, else the counterpart of
 * the one picked in the other mode, else null for the stylesheet's own colour.
 *
 * @param target - The colour.
 * @param theme - The mode.
 * @returns A six-digit hex colour, or null.
 */
export function colorFor(target: ColorTarget, theme: Theme): string | null {
  const own = readStored(storageKey(target, theme));
  if (own && hexPattern.test(own)) return own;
  const other = parseHex(readStored(storageKey(target, opposite(theme))) ?? '');
  return other ? toHex(flipLightness(other)) : null;
}

/**
 * Sets each target's colour for the current mode on <html> (or removes it, for the
 * stylesheet's colour), then makes the text readable on it. When only one end of the
 * backdrop's gradient is picked, the other follows it (see {@link gradientPartner}): a dark
 * centre on the stylesheet's pale edge could not carry readable text across the page.
 */
export function applyColors(): void {
  const theme = currentTheme();
  const colors = new Map(colorTargets.map((target) => [target, colorFor(target, theme)]));
  const [centre, edge] = colorTargets;
  if (centre && edge) {
    const c = colors.get(centre) ?? null;
    const e = colors.get(edge) ?? null;
    if (c && !e) colors.set(edge, toHex(gradientPartner(parseHex(c)!, 'centre')));
    if (e && !c) colors.set(centre, toHex(gradientPartner(parseHex(e)!, 'edge')));
  }
  for (const [target, color] of colors) {
    if (color) document.documentElement.style.setProperty(target.variable, color);
    else document.documentElement.style.removeProperty(target.variable);
  }
  applyContrast();
}

/** Moves colours saved under the old single key to the mode they read as. */
function migrateLegacyColors(): void {
  for (const target of colorTargets) {
    const legacy = parseHex(readStored(legacyKey(target)) ?? '');
    if (!legacy) continue;
    const key = storageKey(target, paletteFor(legacy).scheme);
    if (readStored(key) === null) writeStored(key, toHex(legacy));
    writeStored(legacyKey(target), null);
  }
}

/** Every token the background sets, and the ones the company box sets for its own text. */
const pageTokens: readonly Token[] = [...textTokens, 'surface', 'rule', 'signal-wash'];
const cardTokens: readonly Token[] = [...textTokens, 'rule'];

/**
 * Keeps all text readable after a colour change. With no picked colours it removes every
 * override, so the stylesheet's light and dark designs apply. A picked background colour (either
 * end of the gradient) switches the page to the light or dark palette, whichever reads better
 * on the whole gradient, and nudges each text colour only as far as it must go to reach 4.5:1
 * on both ends. The company boxes get their own text colours, as
 * `--card-*` variables, worked out against the box colour (picked, or the palette's surface).
 */
export function applyContrast(): void {
  const root = document.documentElement;
  for (const token of pageTokens) root.style.removeProperty(`--${token}`);
  for (const token of cardTokens) root.style.removeProperty(`--card-${token}`);
  root.style.removeProperty('color-scheme');
  root.classList.remove('custom-card');

  // Text must read on the whole backdrop, so on both ends of its gradient. An end that was not
  // picked is the stylesheet's, read back from the page.
  const paper = parseHex(root.style.getPropertyValue('--paper'));
  const edge = parseHex(root.style.getPropertyValue('--paper-edge'));
  const card = parseHex(root.style.getPropertyValue('--card'));
  if (paper || edge) {
    // If the stylesheet's end cannot be read, the picked end stands for both.
    const centre = paper ?? parseHex(currentColor('--paper')) ?? edge!;
    const outer = edge ?? parseHex(currentColor('--paper-edge')) ?? centre;
    const { scheme, palette } = paletteForGradient(centre, outer);
    for (const token of pageTokens) root.style.setProperty(`--${token}`, palette[token]);
    root.style.setProperty('color-scheme', scheme);
  }
  if (paper || edge || card) {
    // With no picked box colour, the box is the palette's surface, read back from the page.
    const box = card ?? parseHex(currentColor('--card'));
    if (!box) return;
    const { palette } = paletteFor(box);
    for (const token of cardTokens) root.style.setProperty(`--card-${token}`, palette[token]);
    root.classList.add('custom-card');
  }
}

/**
 * The two pickers, side by side, for the header. Loads the vanilla-colorful elements once the
 * page is running (they need `window`), so they are ready before the first panel opens.
 */
export function ColorPickers() {
  useEffect(() => {
    void import('vanilla-colorful/hex-color-picker.js');
    void import('vanilla-colorful/hex-input.js');
  }, []);

  // Apply the mode and colours saved on an earlier visit, and redo them when the system
  // switches between light and dark (which matters when the visitor has not chosen a mode).
  useEffect(() => {
    const saved = readStored(themeKey);
    if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
    migrateLegacyColors();
    applyColors();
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
 * on in dark mode. Switching mode keeps the visitor's picked colours (see the file summary) and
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
    <button
      type="button"
      role="switch"
      className="theme-switch"
      aria-label="Dark mode"
      aria-checked={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggle}
    >
      <svg className="theme-switch-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
      <svg className="theme-switch-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" />
      </svg>
      <span className="theme-switch-knob" />
    </button>
  );
}

/**
 * A swatch button showing the current colour (for the background, its gradient), with an
 * eye-dropper on it. Pressing it opens a small panel with a vanilla-colorful picker and a hex
 * field for each of the group's colours, and one Reset button. A choice applies at once, as
 * the CSS variable on <html>, and is remembered in localStorage for the current mode. Escape
 * or a click outside closes the panel.
 */
function ColorPicker({ group }: { group: ColorGroup }) {
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState<Record<string, string>>({});
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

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

  function toggle() {
    if (!open) setColors(readColors());
    setOpen(!open);
  }

  // A click or tap anywhere outside closes the panel, and so does Escape. Escape is heard on
  // the whole document: Safari does not focus a button when it is clicked, so focus may not
  // be inside the picker at all.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function reset() {
    // Reset clears the group's colours in both modes, so the other mode's pick does not carry
    // back.
    for (const target of group.targets) {
      writeStored(storageKey(target, 'light'), null);
      writeStored(storageKey(target, 'dark'), null);
    }
    applyColors();
    setColors(readColors());
  }

  // The swatch paints the variables themselves, so it always shows the live colours.
  const [first, second] = group.targets;
  const swatch =
    second && first
      ? `radial-gradient(circle at 50% 25%, var(${first.variable}) 15%, var(${second.variable}) 90%)`
      : `var(${first?.variable ?? '--paper'})`;

  return (
    <div className="color-picker" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="swatch-button"
        aria-label={group.label}
        title={group.label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        {/* The eye-dropper on the swatch takes the text colour that goes with it. */}
        <span className={`swatch swatch-${group.id}`} style={{ background: swatch }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="m2 22 1-1h3l9-9" />
            <path d="M3 21v-3l9-9" />
            <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
          </svg>
        </span>
      </button>
      {open ? (
        <div id={panelId} className="color-panel" role="group" aria-label={group.label}>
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
          <div className="color-panel-row">
            <button type="button" className="color-reset" onClick={reset}>
              Reset
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One colour in a panel: an optional heading (such as "Centre"), the picker and the hex field.
 * Either control reports a change through `color-changed`; only six-digit hex values apply.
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
      <hex-input ref={input} color={color ?? undefined} prefixed>
        <input aria-label={`${target.label}, hex value`} spellCheck={false} />
      </hex-input>
    </div>
  );
}

/** The variable's current value on <html>, as the stylesheet resolves it. */
function currentColor(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}
