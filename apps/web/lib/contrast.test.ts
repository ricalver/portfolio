/**
 * Unit tests for the contrast helpers behind the color pickers.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contrastRatio,
  ensureContrast,
  flipLightness,
  gradientPartner,
  minimumContrast,
  paletteFor,
  paletteForGradient,
  luminance,
  palettes,
  parseHex,
  textTokens,
  toHex,
  type Rgb,
} from './contrast';

/** Every color on a 16-step grid per channel: 4,096 backgrounds from black to white. */
const grid: Rgb[] = [];
for (let r = 0; r <= 255; r += 17)
  for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) grid.push([r, g, b]);

describe('contrast', () => {
  it('reads and writes hex', () => {
    expect(parseHex('#0a6b75')).toEqual([10, 107, 117]);
    expect(parseHex('red')).toBeNull();
    expect(parseHex('#fff')).toBeNull();
    expect(toHex([10, 107, 117])).toBe('#0a6b75');
  });

  it('gives the WCAG ratios', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([119, 119, 119], [119, 119, 119])).toBe(1);
    // #767676 on white is the classic just-passing gray.
    expect(contrastRatio(parseHex('#767676')!, [255, 255, 255])).toBeCloseTo(4.54, 2);
  });

  it('leaves a color alone when it already has enough contrast', () => {
    const ink = parseHex(palettes.light.ink)!;
    expect(ensureContrast(ink, [255, 255, 255])).toEqual(ink);
  });

  it('reaches 4.5:1 for every text token on every background on the grid', () => {
    for (const background of grid) {
      const { palette } = paletteFor(background);
      for (const token of textTokens) {
        const ratio = contrastRatio(parseHex(palette[token])!, background);
        if (ratio < minimumContrast) {
          throw new Error(`${token} ${palette[token]} on ${toHex(background)} is ${ratio}`);
        }
      }
    }
  });

  it('keeps text readable on the palette surface as well as on the picked background', () => {
    // Regression: mid gray chose the dark palette but pushed its text towards black, which
    // left the skill tags (dark surface) with dark text.
    for (const background of grid) {
      const { palette } = paletteFor(background);
      const surface = parseHex(palette.surface)!;
      for (const token of ['ink', 'muted'] as const) {
        const ratio = contrastRatio(parseHex(palette[token])!, surface);
        if (ratio < minimumContrast) {
          throw new Error(`${token} on surface for ${toHex(background)} is ${ratio}`);
        }
      }
    }
  });

  it('uses the dark palette on dark backgrounds and the light one on light', () => {
    expect(paletteFor([0, 0, 0]).scheme).toBe('dark');
    expect(paletteFor([20, 30, 60]).scheme).toBe('dark');
    expect(paletteFor([255, 255, 255]).scheme).toBe('light');
    expect(paletteFor([254, 240, 138]).scheme).toBe('light');
  });

  // The default backdrop is a gradient from --paper to --paper-edge (globals.css). The page text
  // follows the edge, so the design colors must read on it as they are.
  it.each([
    ['light', '#e4eaf2'],
    ['dark', '#11273b'],
  ] as const)('keeps the %s design colors on the default edge', (scheme, edge) => {
    expect(paletteFor(parseHex(edge)!).palette).toEqual(palettes[scheme]);
  });

  // The company boxes are painted with the center: light mode's white center keeps the light
  // design; dark mode's navy center keeps dark text, nudged lighter where it must be, which
  // globals.css spells out as the dark blocks' --card-* colors.
  it('gives the default boxes the text colors globals.css sets for them', () => {
    expect(paletteFor(parseHex('#ffffff')!).palette).toEqual(palettes.light);
    const box = paletteFor(parseHex('#264d73')!);
    expect(box.scheme).toBe('dark');
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    for (const block of [
      css.slice(css.indexOf('@media (prefers-color-scheme: dark)')),
      css.slice(css.indexOf(":root[data-theme='dark'] {")),
    ]) {
      const ownBlock = block.slice(0, block.indexOf('}'));
      expect(ownBlock).toMatch(/--paper: #264d73;/);
      for (const token of [
        'ink',
        'muted',
        'rule',
        'signal',
        'signal-strong',
        'provisional',
        'danger',
      ] as const) {
        expect(ownBlock, `--card-${token}`).toMatch(
          new RegExp(`--card-${token}: ${box.palette[token]};`),
        );
      }
    }
  });

  it('flips lightness but keeps the hue', () => {
    expect(flipLightness([255, 255, 255])).toEqual([0, 0, 0]);
    expect(flipLightness([0, 0, 0])).toEqual([255, 255, 255]);
    // Pale blue becomes deep blue: still bluest, now dark.
    const [r, g, b] = flipLightness(parseHex('#dbeafe')!);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(paletteFor([r, g, b]).scheme).toBe('dark');
    for (const color of grid) {
      const back = flipLightness(flipLightness(color));
      back.forEach((channel, i) => expect(Math.abs(channel - color[i]!)).toBeLessThanOrEqual(2));
    }
  });

  it('matches the palettes in globals.css', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const [light, dark] = [
      css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {'))),
      css.slice(css.indexOf('@media (prefers-color-scheme: dark)')),
    ];
    const toggled = css.slice(css.indexOf(":root[data-theme='dark'] {"));
    for (const [scheme, block] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      for (const [token, value] of Object.entries(palettes[scheme])) {
        expect(block, `${scheme} --${token}`).toMatch(new RegExp(`--${token}: ${value};`));
      }
    }
    // The toggle's dark block repeats the system dark block.
    for (const [token, value] of Object.entries(palettes.dark)) {
      expect(toggled.slice(0, toggled.indexOf('}')), `toggle --${token}`).toMatch(
        new RegExp(`--${token}: ${value};`),
      );
    }
  });
});

describe('palette for a gradient', () => {
  // Pairs of ends that are both light or both dark (luminance on the same side of the point
  // where black and white stand out equally): every text token must read on both ends.
  const middle = 0.179;
  const pairs: [Rgb, Rgb][] = [];
  for (let i = 0; i < grid.length; i += 37) {
    for (let j = 0; j < grid.length; j += 211) {
      const a = grid[i]!;
      const b = grid[j]!;
      if (luminance(a) > middle === luminance(b) > middle) pairs.push([a, b]);
    }
  }

  it('reads at 4.5:1 or more on both ends of any light-light or dark-dark gradient', () => {
    expect(pairs.length).toBeGreaterThan(500);
    for (const [a, b] of pairs) {
      const { palette } = paletteForGradient(a, b);
      for (const token of textTokens) {
        const text = parseHex(palette[token])!;
        expect(contrastRatio(text, a), `${token} on ${toHex(a)}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(text, b), `${token} on ${toHex(b)}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('is the same as the single-color palette when both ends match', () => {
    for (const color of grid.filter((_, i) => i % 97 === 0)) {
      expect(paletteForGradient(color, color)).toEqual(paletteFor(color));
    }
  });

  it('picks the scheme that reads better on the harder end', () => {
    // Pale center, deep edge: white text fails on the pale end, black on the deep one;
    // the scheme follows whichever end leaves more contrast.
    expect(paletteForGradient(parseHex('#7a3cff')!, parseHex('#120826')!).scheme).toBe('dark');
    expect(paletteForGradient(parseHex('#ffffff')!, parseHex('#b8c4d4')!).scheme).toBe('light');
  });
});

describe('gradient partner', () => {
  it('scales the stylesheet-like way: 90% for light, 50% for dark, keeping the hue', () => {
    expect(toHex(gradientPartner(parseHex('#ffffff')!, 'center'))).toBe('#e6e6e6');
    expect(toHex(gradientPartner(parseHex('#204060')!, 'center'))).toBe('#102030');
    expect(toHex(gradientPartner(parseHex('#102030')!, 'edge'))).toBe('#204060');
  });

  it('always stays in the picked color scheme, so text can read on both ends', () => {
    for (const color of grid.filter((_, i) => i % 7 === 0)) {
      for (const end of ['center', 'edge'] as const) {
        const partner = gradientPartner(color, end);
        expect(paletteFor(partner).scheme).toBe(paletteFor(color).scheme);
      }
    }
  });

  it('falls back to a flat backdrop when scaling would cross into the other scheme', () => {
    // Mid gray that reads as dark: doubled it would read as light.
    const gray = parseHex('#707070')!;
    expect(gradientPartner(gray, 'edge')).toEqual(gray);
  });
});
