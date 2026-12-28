/**
 * Tests of which touch drags the phone's window keeps from the page.
 */

import { containTouch } from '@/apps/sip-phone/react/contain-touch';

/** A window with a list in it, `room` pixels taller than what shows. */
function setUp(room: number) {
  const root = document.createElement('div');
  const list = document.createElement('div');
  list.style.overflowY = 'auto';
  Object.defineProperties(list, {
    clientHeight: { value: 100 },
    scrollHeight: { value: 100 + room },
  });
  root.append(list);
  document.body.append(root);
  return { root, list, undo: containTouch(root) };
}

/** Sends a touch event with a finger at each height, and says whether it was stopped. */
function touch(target: Element, type: string, ...heights: number[]): boolean {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { touches: heights.map((clientY) => ({ clientX: 0, clientY })) });
  return !target.dispatchEvent(event);
}

/** Drags one finger, and says whether the page was kept from scrolling. */
function drag(target: Element, from: number, to: number): boolean {
  touch(target, 'touchstart', from);
  return touch(target, 'touchmove', to);
}

describe('containTouch', () => {
  afterEach(() => document.body.replaceChildren());

  it('stops a drag on a part that does not scroll', () => {
    const { root } = setUp(50);
    expect(drag(root, 100, 80)).toBe(true);
  });

  it('lets a list scroll, but not past its ends', () => {
    const { list } = setUp(50);
    expect(drag(list, 100, 80)).toBe(false);
    expect(drag(list, 80, 100)).toBe(true);
    list.scrollTop = 50;
    expect(drag(list, 100, 80)).toBe(true);
    expect(drag(list, 80, 100)).toBe(false);
  });

  it('stops a drag on a list too short to scroll', () => {
    const { list } = setUp(0);
    expect(drag(list, 100, 80)).toBe(true);
  });

  it('leaves a pinch to the page', () => {
    const { root } = setUp(0);
    touch(root, 'touchstart', 100, 200);
    expect(touch(root, 'touchmove', 80, 220)).toBe(false);
  });

  it('lets go when undone', () => {
    const { root, undo } = setUp(0);
    undo?.();
    expect(drag(root, 100, 80)).toBe(false);
  });
});
