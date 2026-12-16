'use client';

/**
 * Header colour pickers for the page background and the company boxes, built on the
 * vanilla-colorful web components.
 *
 * @packageDocumentation
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';

/** One colour a visitor can change: the CSS variable it sets and how it is labelled. */
export interface ColorTarget {
  /** Short id, used in the storage key and the swatch's shape class. */
  id: string;
  /** The button's accessible name. */
  label: string;
  /** The CSS custom property on <html> that the colour sets. */
  variable: `--${string}`;
}

/** The two colours in the header: the page background and the company boxes. */
export const colorTargets: readonly ColorTarget[] = [
  { id: 'background', label: 'Background colour', variable: '--paper' },
  { id: 'card', label: 'Company box colour', variable: '--card' },
];

/**
 * Where a chosen colour is kept between visits, in localStorage.
 *
 * @param target - The colour.
 * @returns The storage key.
 */
export function storageKey(target: ColorTarget): string {
  return `portfolio:color:${target.id}`;
}

const hexPattern = /^#[0-9a-f]{6}$/i;

/**
 * The two pickers, side by side, for the header. Loads the vanilla-colorful elements once the
 * page is running (they need `window`), so they are ready before the first panel opens.
 */
export function ColorPickers() {
  useEffect(() => {
    void import('vanilla-colorful/hex-color-picker.js');
    void import('vanilla-colorful/hex-input.js');
  }, []);

  return (
    <div className="color-pickers">
      {colorTargets.map((target) => (
        <ColorPicker key={target.id} target={target} />
      ))}
    </div>
  );
}

/**
 * A round swatch button showing the current colour. Pressing it opens a small panel with the
 * vanilla-colorful picker, a hex field and a reset button. The choice applies at once, as the
 * CSS variable on <html>, and is remembered in localStorage. Escape or a click outside closes
 * the panel.
 */
function ColorPicker({ target }: { target: ColorTarget }) {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState<string | null>(null);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLElement>(null);
  const input = useRef<HTMLElement>(null);

  const apply = useCallback(
    (value: string) => {
      document.documentElement.style.setProperty(target.variable, value);
      setColor(value);
      try {
        localStorage.setItem(storageKey(target), value);
      } catch {
        // Storage can be full or blocked; the colour still applies for this visit.
      }
    },
    [target],
  );

  // Apply a colour saved on an earlier visit.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(storageKey(target));
    } catch {
      saved = null;
    }
    if (saved && hexPattern.test(saved)) {
      document.documentElement.style.setProperty(target.variable, saved);
    }
  }, [target]);

  function toggle() {
    if (!open) setColor(currentColor(target.variable));
    setOpen(!open);
  }

  // Listen for changes from both components.
  useEffect(() => {
    if (!open) return;
    const elements = [picker.current, input.current].filter(
      (element): element is HTMLElement => element !== null,
    );
    const onChange = (event: Event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      if (hexPattern.test(value)) apply(value);
    };
    for (const element of elements) element.addEventListener('color-changed', onChange);
    return () => {
      for (const element of elements) element.removeEventListener('color-changed', onChange);
    };
  }, [open, apply]);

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
    document.documentElement.style.removeProperty(target.variable);
    try {
      localStorage.removeItem(storageKey(target));
    } catch {
      // Nothing saved to remove.
    }
    setColor(currentColor(target.variable));
  }

  return (
    <div className="color-picker" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="swatch-button"
        aria-label={target.label}
        title={target.label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        {/* The swatch paints the variable itself, so it always shows the live colour. */}
        <span
          className={`swatch swatch-${target.id}`}
          style={{ background: `var(${target.variable})` }}
        />
      </button>
      {open ? (
        <div id={panelId} className="color-panel" role="group" aria-label={target.label}>
          <hex-color-picker ref={picker} color={color ?? undefined} />
          <div className="color-panel-row">
            <hex-input ref={input} color={color ?? undefined} prefixed>
              <input aria-label={`${target.label}, hex value`} spellCheck={false} />
            </hex-input>
            <button type="button" className="color-reset" onClick={reset}>
              Reset
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The variable's current value on <html>, as the stylesheet resolves it. */
function currentColor(variable: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}
