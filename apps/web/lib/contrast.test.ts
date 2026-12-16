/**
 * Unit tests for the contrast helpers behind the colour pickers.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contrastRatio,
  ensureContrast,
  flipLightness,
  minimumContrast,
  paletteFor,
  palettes,
  parseHex,
  textTokens,
  toHex,
  type Rgb,
} from './contrast';

/** Every colour on a 16-step grid per channel: 4,096 backgrounds from black to white. */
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
    // #767676 on white is the classic just-passing grey.
    expect(contrastRatio(parseHex('#767676')!, [255, 255, 255])).toBeCloseTo(4.54, 2);
  });

  it('leaves a colour alone when it already has enough contrast', () => {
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
    // Regression: mid grey chose the dark palette but pushed its text towards black, which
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

  // The default backdrop is a gradient from --paper to --paper-edge (globals.css): the design
  // colours must already be readable at both ends, so nothing is nudged until a pick.
  it.each([
    ['light', '#ffffff', '#e4eaf2'],
    ['dark', '#163049', '#0a1118'],
  ] as const)('keeps the %s design colours across the default gradient', (scheme, centre, edge) => {
    expect(paletteFor(parseHex(centre)!).palette).toEqual(palettes[scheme]);
    expect(paletteFor(parseHex(edge)!).palette).toEqual(palettes[scheme]);
  });

  it('flips lightness but keeps the hue', () => {
    expect(flipLightness([255, 255, 255])).toEqual([0, 0, 0]);
    expect(flipLightness([0, 0, 0])).toEqual([255, 255, 255]);
    // Pale blue becomes deep blue: still bluest, now dark.
    const [r, g, b] = flipLightness(parseHex('#dbeafe')!);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(paletteFor([r, g, b]).scheme).toBe('dark');
    for (const colour of grid) {
      const back = flipLightness(flipLightness(colour));
      back.forEach((channel, i) => expect(Math.abs(channel - colour[i]!)).toBeLessThanOrEqual(2));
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
