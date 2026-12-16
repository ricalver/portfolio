/**
 * Colour contrast helpers for the header colour pickers: WCAG contrast ratios and text
 * colours that stay readable on any background a visitor picks.
 *
 * @packageDocumentation
 */

/** An RGB colour, each channel 0 to 255. */
export type Rgb = readonly [number, number, number];

/** The design tokens that change with the colour scheme. Mirrors `:root` in `globals.css`. */
export interface Palette {
  /** Panels, form fields and the default company box. */
  surface: string;
  /** Body text. */
  ink: string;
  /** Secondary text. */
  muted: string;
  /** Borders and the timeline line. */
  rule: string;
  /** Links, buttons and the timeline circles. */
  signal: string;
  /** Hover state of `signal`. */
  'signal-strong': string;
  /** Tinted panels. */
  'signal-wash': string;
  /** Provisional responses in the call diagram. */
  provisional: string;
  /** Form errors. */
  danger: string;
}

/** The token names in a {@link Palette}. */
export type Token = keyof Palette;

/** The light and dark palettes from `globals.css`. A unit test keeps the two in step. */
export const palettes: Readonly<Record<'light' | 'dark', Palette>> = {
  light: {
    surface: '#ffffff',
    ink: '#16202c',
    muted: '#4a5767',
    rule: '#cbd4df',
    signal: '#0a6b75',
    'signal-strong': '#06525a',
    'signal-wash': '#e1f0f1',
    provisional: '#8a5700',
    danger: '#b0262a',
  },
  dark: {
    surface: '#141e29',
    ink: '#e3eaf2',
    muted: '#a2b0bf',
    rule: '#2b3847',
    signal: '#5ec6cf',
    'signal-strong': '#8adbe1',
    'signal-wash': '#12303a',
    provisional: '#e9b250',
    danger: '#ff8a85',
  },
};

/** The tokens used as text (or as a background under text), which must meet 4.5:1. */
export const textTokens: readonly Token[] = [
  'ink',
  'muted',
  'signal',
  'signal-strong',
  'provisional',
  'danger',
];

/** WCAG AA contrast for normal-size text. */
export const minimumContrast = 4.5;

const hexPattern = /^#([0-9a-f]{6})$/i;

/**
 * Reads a six-digit hex colour.
 *
 * @param hex - Such as `#0a6b75`.
 * @returns The channels, or null when it is not a six-digit hex colour.
 */
export function parseHex(hex: string): Rgb | null {
  const match = hexPattern.exec(hex.trim());
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * Writes a colour as six-digit hex.
 *
 * @param rgb - The channels; each is rounded and clamped to 0 to 255.
 * @returns Such as `#0a6b75`.
 */
export function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * WCAG relative luminance, from 0 (black) to 1 (white).
 *
 * @param rgb - The colour.
 * @returns Its luminance.
 */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG contrast ratio between two colours, from 1 (none) to 21 (black on white).
 *
 * @param a - One colour.
 * @param b - The other.
 * @returns The ratio.
 */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const black: Rgb = [0, 0, 0];
const white: Rgb = [255, 255, 255];

/**
 * Keeps a text colour's hue but moves it towards black or white, whichever stands out more
 * from the background, just far enough to meet the contrast asked for. A colour that already
 * meets it is returned unchanged. Black or white always reaches 4.5:1 against any
 * background, so the result always meets the minimum.
 *
 * @param text - The text colour.
 * @param background - What it sits on.
 * @param minimum - The ratio to reach; 4.5 unless given.
 * @param towards - Move towards black or white; whichever stands out more unless given.
 * @returns The adjusted colour.
 */
export function ensureContrast(
  text: Rgb,
  background: Rgb,
  minimum = minimumContrast,
  towards: 'black' | 'white' = bestExtreme(background),
): Rgb {
  if (contrastRatio(text, background) >= minimum) return text;
  const target = towards === 'black' ? black : white;
  // Find the smallest step towards the target that is enough.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 20; i += 1) {
    const mid = (low + high) / 2;
    if (contrastRatio(mix(text, target, mid), background) >= minimum) high = mid;
    else low = mid;
  }
  // Rounding to whole channels can lose a little contrast, so step on until it holds.
  let result = round(mix(text, target, high));
  for (let t = high; contrastRatio(result, background) < minimum && t < 1; t += 0.01) {
    result = round(mix(text, target, Math.min(1, t)));
  }
  return contrastRatio(result, background) >= minimum ? result : target;
}

/** Black or white, whichever has more contrast with the background (always at least 4.58:1). */
function bestExtreme(background: Rgb): 'black' | 'white' {
  return contrastRatio(black, background) >= contrastRatio(white, background) ? 'black' : 'white';
}

function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * amount) as unknown as Rgb;
}

function round(rgb: Rgb): Rgb {
  return rgb.map((channel) => Math.round(channel)) as unknown as Rgb;
}

/**
 * The palette to use on a background a visitor picked. Where black text stands out more than
 * white, it is the light palette with text moved towards black; otherwise the dark palette
 * with text moved towards white. Each text token moves only as far as it must to reach 4.5:1.
 * Moving every token the same way keeps text readable on the palette's surface colour too.
 *
 * @param background - The picked colour.
 * @returns The colour scheme it reads as, and the full palette for it.
 */
export function paletteFor(background: Rgb): { scheme: 'light' | 'dark'; palette: Palette } {
  return paletteForGradient(background, background);
}

/**
 * The palette for text on a gradient between two colours. The gradient's colours lie between
 * its ends, so text readable on both ends is readable all the way across. The scheme is the
 * one whose extreme (black or white) stands out better from the harder of the two ends; each
 * text token then moves towards it until it reaches 4.5:1 on both ends. When the ends are
 * far apart (one very light, one very dark) no colour reads well on both, and the token goes
 * all the way to black or white, the best there is.
 *
 * @param centre - One end of the gradient.
 * @param edge - The other end.
 * @returns The colour scheme the gradient reads as, and the full palette for it.
 */
export function paletteForGradient(
  centre: Rgb,
  edge: Rgb,
): { scheme: 'light' | 'dark'; palette: Palette } {
  const worst = (text: Rgb) => Math.min(contrastRatio(text, centre), contrastRatio(text, edge));
  const towards = worst(black) >= worst(white) ? 'black' : 'white';
  const scheme = towards === 'black' ? 'light' : 'dark';
  const palette = { ...palettes[scheme] };
  for (const token of textTokens) {
    const onCentre = ensureContrast(parseHex(palette[token])!, centre, minimumContrast, towards);
    palette[token] = toHex(ensureContrast(onCentre, edge, minimumContrast, towards));
  }
  return { scheme, palette };
}

/**
 * The other end of the backdrop's gradient when a visitor has picked only one. Its edge is the
 * centre scaled down (to 90% in a light scheme, 50% in a dark one, as the stylesheet's own
 * gradients are), and its centre the edge scaled up, so the glow keeps the picked hue. Should
 * scaling carry it into the other scheme, where no text could read on both ends, the picked
 * colour is used for both and the backdrop is flat.
 *
 * @param picked - The colour the visitor chose.
 * @param end - Which end was picked.
 * @returns The colour for the other end.
 */
export function gradientPartner(picked: Rgb, end: 'centre' | 'edge'): Rgb {
  const { scheme } = paletteFor(picked);
  const factor = scheme === 'light' ? 0.9 : 0.5;
  const scale = end === 'centre' ? factor : 1 / factor;
  const partner = round(picked.map((c) => Math.min(255, c * scale)) as unknown as Rgb);
  return paletteFor(partner).scheme === scheme ? partner : picked;
}

/**
 * The same colour for the other mode: hue and saturation kept, lightness turned upside down
 * (HSL lightness L becomes 1 - L). A pale blue becomes a deep blue and back again; mid tones
 * stay mid. Flipping twice returns the original, give or take rounding.
 *
 * @param rgb - The colour.
 * @returns Its light-for-dark (or dark-for-light) counterpart.
 */
export function flipLightness(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map((channel) => channel / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  hue = (hue * 60 + 360) % 360;

  const flipped = 1 - lightness;
  const chroma = (1 - Math.abs(2 * flipped - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = flipped - chroma / 2;
  const sector = Math.floor(hue / 60) % 6;
  const [r1, g1, b1] = (
    [
      [chroma, x, 0],
      [x, chroma, 0],
      [0, chroma, x],
      [0, x, chroma],
      [x, 0, chroma],
      [chroma, 0, x],
    ] as const
  )[sector]!;
  return round([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255]);
}
