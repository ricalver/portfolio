/**
 * Unit tests for the glow's center and size: reading what was saved, keeping it in range and
 * setting it on the page.
 *
 * @packageDocumentation
 */

import { applyGlow, clampGlow, defaultGlow, isDefaultGlow, parseGlow } from '@/lib/glow';

describe('glow', () => {
  it('reads a saved glow', () => {
    expect(parseGlow('{"x":20,"y":66,"size":1.5}')).toEqual({ x: 20, y: 66, size: 1.5 });
  });

  it.each([null, '', 'not json', '42', 'null', '[]', '"text"'])(
    'gives the stylesheet glow for %j',
    (saved) => {
      expect(parseGlow(saved)).toEqual(defaultGlow);
    },
  );

  it('keeps the stylesheet value for a field that is missing or not a number', () => {
    expect(parseGlow('{"x":30,"y":"lots","size":null}')).toEqual({ ...defaultGlow, x: 30 });
    expect(parseGlow('{"x":1e999}')).toEqual(defaultGlow); // Infinity after parsing.
  });

  it('keeps the center on the window and the size in range', () => {
    expect(clampGlow({ x: -10, y: 140, size: 9 })).toEqual({ x: 0, y: 100, size: 2 });
    expect(clampGlow({ x: 33.6, y: 0.2, size: 0.1 })).toEqual({ x: 34, y: 0, size: 0.5 });
    expect(parseGlow('{"x":500,"y":-3,"size":0}')).toEqual({ x: 100, y: 0, size: 0.5 });
  });

  it('sets the variables on <html>, and removes them for the stylesheet glow', () => {
    const root = document.createElement('div');
    applyGlow(root, { x: 20, y: 66, size: 1.5 });
    expect(root.style.getPropertyValue('--glow-x')).toBe('20%');
    expect(root.style.getPropertyValue('--glow-y')).toBe('66%');
    expect(root.style.getPropertyValue('--glow-size')).toBe('1.5');

    applyGlow(root, defaultGlow);
    expect(root.getAttribute('style') ?? '').toBe('');
    expect(isDefaultGlow({ ...defaultGlow })).toBe(true);
    expect(isDefaultGlow({ ...defaultGlow, size: 1.1 })).toBe(false);
  });
});
