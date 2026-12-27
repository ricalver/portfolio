/**
 * Tests of `useMovable`'s hold: while a drag on an edge moves the window itself, keeping it on
 * screen must not move it again.
 */

import { act, renderHook } from '@testing-library/react';
import { useMovable } from '@/apps/sip-phone/react/use-movable';

/** A 360 by 500 window whose top sits 40 px above the screen, as one grows upward. */
function window500() {
  const element = document.createElement('section');
  const box = { offsetLeft: 700, offsetTop: -40, offsetWidth: 360, offsetHeight: 500 };
  for (const [name, value] of Object.entries(box))
    Object.defineProperty(element, name, { value, configurable: true });
  return { current: element };
}

describe('useMovable', () => {
  it('keeps a growing window on screen', () => {
    const { result } = renderHook(() => useMovable(true, window500()));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.offset.y).toBeGreaterThan(0);
  });

  it('leaves the window where it is while held, as during a drag on an edge', () => {
    const { result } = renderHook(() => useMovable(true, window500()));
    act(() => result.current.hold(true));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.offset).toEqual({ x: 0, y: 0 });
    act(() => result.current.hold(false));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.offset.y).toBeGreaterThan(0);
  });
});
