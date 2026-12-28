/**
 * `containTouch`: keeps a drag on a fixed part of the page, such as the phone's window, from
 * scrolling the page behind it. A drag on something inside that can scroll its way still does.
 *
 * `overscroll-behavior` alone can't: it says nothing about a drag that starts on a part that
 * doesn't scroll, and not every browser applies it to a list too short to scroll.
 *
 * @packageDocumentation
 */

/** Whether `element` scrolls along an axis, and has room left in the direction of the drag. */
function canScroll(element: Element, across: boolean, by: number): boolean {
  const style = getComputedStyle(element);
  if (!/auto|scroll/.test(across ? style.overflowX : style.overflowY)) return false;
  const at = across ? element.scrollLeft : element.scrollTop;
  const most = across
    ? element.scrollWidth - element.clientWidth
    : element.scrollHeight - element.clientHeight;
  // A pixel of slack: scroll positions can be fractions.
  return by > 0 ? at < most - 1 : at > 0;
}

/**
 * Stops one-finger drags on `root` from scrolling the page. Fits a React `ref` directly.
 *
 * @param root - The element that keeps its drags.
 * @returns Undoes it.
 */
export function containTouch(root: HTMLElement | null): (() => void) | undefined {
  if (root === null) return undefined;
  let start: Touch | undefined;
  // Settled by a drag's first move, as the browser does: it scrolls one thing until it ends.
  let scrollsInside: boolean | undefined;
  const begin = (event: TouchEvent) => {
    start = event.touches.length === 1 ? event.touches[0] : undefined;
    scrollsInside = undefined;
  };
  const move = (event: TouchEvent) => {
    const now = event.touches[0];
    // Two fingers zoom the page, which stays possible.
    if (start === undefined || now === undefined || event.touches.length > 1) return;
    if (scrollsInside === undefined) {
      const x = start.clientX - now.clientX;
      const y = start.clientY - now.clientY;
      if (x === 0 && y === 0) return;
      const across = Math.abs(x) > Math.abs(y);
      scrollsInside = false;
      for (
        let element = event.target instanceof Element ? event.target : null;
        element !== null && root.contains(element);
        element = element.parentElement
      ) {
        if (canScroll(element, across, across ? x : y)) {
          scrollsInside = true;
          break;
        }
      }
    }
    if (!scrollsInside && event.cancelable) event.preventDefault();
  };
  root.addEventListener('touchstart', begin, { passive: true });
  root.addEventListener('touchmove', move, { passive: false });
  return () => {
    root.removeEventListener('touchstart', begin);
    root.removeEventListener('touchmove', move);
  };
}
