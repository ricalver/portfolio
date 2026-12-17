/**
 * Where the backdrop's glow sits and how big it is: the center of its radial gradient, as a
 * point on the window, and its size against the stylesheet's own. The visitor sets both in the
 * background panel; they apply to light and dark mode alike, and are kept in localStorage.
 *
 * @packageDocumentation
 */

/** The glow's center and size. */
export interface Glow {
  /** The center's distance from the left of the window, in percent (0 to 100). */
  x: number;
  /** The center's distance from the top of the window, in percent (0 to 100). */
  y: number;
  /** The glow's size, as a share of the stylesheet's (0.5 to 2; 1 is the gradient as drawn). */
  size: number;
}

/** The stylesheet's glow: 10% across and 30% down the window, at 80% of the size drawn. */
export const defaultGlow: Readonly<Glow> = { x: 10, y: 30, size: 0.8 };

/** The smallest and largest glow size the panel offers. */
export const glowSizeRange = { min: 0.5, max: 2 } as const;

/** Where the glow is kept between visits, in localStorage. */
export const glowKey = 'portfolio:glow';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Keeps a glow inside its limits: the center on the window and the size in range, each
 * rounded to a tidy step.
 *
 * @param glow - The glow to check.
 * @returns The same glow, moved inside the limits where it was outside them.
 */
export function clampGlow(glow: Glow): Glow {
  return {
    x: Math.round(clamp(glow.x, 0, 100)),
    y: Math.round(clamp(glow.y, 0, 100)),
    size: Math.round(clamp(glow.size, glowSizeRange.min, glowSizeRange.max) * 100) / 100,
  };
}

/**
 * Reads a glow saved in localStorage. Anything that is not a saved glow (missing, not JSON,
 * the wrong shape) gives the stylesheet's; a field that is missing or not a finite number
 * keeps the stylesheet's value for that field.
 *
 * @param saved - The stored text, or null when nothing was saved.
 * @returns The glow to show.
 */
export function parseGlow(saved: string | null): Glow {
  if (!saved) return { ...defaultGlow };
  let value: unknown;
  try {
    value = JSON.parse(saved);
  } catch {
    return { ...defaultGlow };
  }
  if (typeof value !== 'object' || value === null) return { ...defaultGlow };
  const record = value as Record<string, unknown>;
  const field = (name: keyof Glow) => {
    const n = record[name];
    return typeof n === 'number' && Number.isFinite(n) ? n : defaultGlow[name];
  };
  return clampGlow({ x: field('x'), y: field('y'), size: field('size') });
}

/**
 * Whether a glow is the stylesheet's own, so nothing needs saving or setting.
 *
 * @param glow - The glow to check.
 * @returns True for the default glow.
 */
export function isDefaultGlow(glow: Glow): boolean {
  return glow.x === defaultGlow.x && glow.y === defaultGlow.y && glow.size === defaultGlow.size;
}

/**
 * Sets the glow on <html> as `--glow-x`, `--glow-y` and `--glow-size`, which the backdrop in
 * `globals.css` reads. The default glow removes them, so the stylesheet's values apply.
 *
 * @param root - The element to set them on (normally <html>).
 * @param glow - The glow to show.
 */
export function applyGlow(root: HTMLElement, glow: Glow): void {
  if (isDefaultGlow(glow)) {
    for (const name of ['--glow-x', '--glow-y', '--glow-size']) root.style.removeProperty(name);
    return;
  }
  root.style.setProperty('--glow-x', `${glow.x}%`);
  root.style.setProperty('--glow-y', `${glow.y}%`);
  root.style.setProperty('--glow-size', String(glow.size));
}
