'use client';

/**
 * `useMovable`: lets the visitor move the phone's window by its title bar, with the pointer or
 * the arrow keys, and keeps it on screen.
 *
 * Written here rather than taken from a drag library: it moves one element by a transform,
 * needs keyboard moves (which the popular drag libraries leave to the app), and stays small.
 *
 * @packageDocumentation
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';

/** How far one arrow key press moves the window, in pixels; Shift moves it further. */
export const moveStep = 16;
/** How far one arrow key press with Shift moves it. */
export const moveStepLarge = 64;
/** The gap the window keeps from the screen's edges, in pixels. */
const edge = 8;

/** A move from the window's docked place, in pixels. */
export interface Offset {
  /** Rightward. */
  readonly x: number;
  /** Downward. */
  readonly y: number;
}

/** What {@link useMovable} gives the window. */
export interface Movable {
  /** How far the window is from its docked place. */
  readonly offset: Offset;
  /** Puts the window back in its docked place. */
  readonly reset: () => void;
  /**
   * Moves the window by `by`, kept on screen, while it can move: as a drag on its right or bottom
   * edge resizes it, that edge follows the pointer.
   */
  readonly nudge: (by: Offset) => void;
  /**
   * Holds the window's place while true, such as during a drag on an edge, which moves the
   * window itself: keeping it on screen meanwhile would move it a second time.
   */
  readonly hold: (on: boolean) => void;
  /** Handlers for the part the visitor drags, the title bar. */
  readonly dragHandlers: {
    /** Starts a drag, unless it began on one of the title bar's buttons. */
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    /** Moves the window with the pointer, kept on screen. */
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    /** Ends the drag. */
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    /** Ends the drag when the browser takes the pointer away. */
    readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  };
  /** The key handler for the move handle: the arrow keys move the window. */
  readonly onHandleKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

const docked: Offset = { x: 0, y: 0 };

/**
 * `next`, kept so the window stays on screen. The docked box is read from layout
 * (`offsetLeft` and friends), which leaves out the offset and any opening animation, so
 * neither a fast drag nor the slide-in can throw it off.
 */
function onScreen(element: HTMLElement | null, next: Offset, top: number): Offset {
  // A hidden window has no box to keep on screen; it keeps its place for when it opens.
  if (element === null || element.hidden) return next;
  const left = element.offsetLeft;
  const boxTop = element.offsetTop;
  const box = { width: element.offsetWidth, height: element.offsetHeight };
  const clamp = (value: number, low: number, high: number) =>
    Math.min(Math.max(value, low), Math.max(low, high));
  return {
    x: clamp(next.x, edge - left, window.innerWidth - edge - (left + box.width)),
    y: clamp(next.y, top + edge - boxTop, window.innerHeight - edge - (boxTop + box.height)),
  };
}

/**
 * Makes `element` movable while `enabled`. Turning it off puts the window back. Hiding the
 * window keeps its place, so it opens where the visitor left it.
 *
 * @param enabled - Whether the visitor may move it.
 * @param element - The window.
 * @param topInset - How much of the top of the screen the page covers, in pixels, such as a
 * sticky header's bottom edge: the window stays below it.
 * @returns The offset to apply and the handlers.
 */
export function useMovable(
  enabled: boolean,
  element: RefObject<HTMLElement | null>,
  topInset: () => number = () => 0,
): Movable {
  const [offset, setOffset] = useState<Offset>(docked);
  const current = useRef(offset);
  const drag = useRef<{ x: number; y: number; from: Offset } | undefined>(undefined);
  const insetRef = useRef(topInset);
  const held = useRef(false);
  const hold = useCallback((on: boolean) => {
    held.current = on;
  }, []);
  useEffect(() => {
    insetRef.current = topInset;
  });

  const moveTo = useCallback(
    (next: Offset) => {
      const kept = onScreen(element.current, next, insetRef.current());
      current.current = kept;
      setOffset(kept);
    },
    [element],
  );
  const reset = useCallback(() => {
    current.current = docked;
    setOffset(docked);
  }, []);

  const nudge = useCallback(
    (by: Offset) => {
      if (enabled) moveTo({ x: current.current.x + by.x, y: current.current.y + by.y });
    },
    [enabled, moveTo],
  );

  useEffect(() => {
    if (!enabled) {
      queueMicrotask(reset);
      return;
    }
    // A smaller screen, or the window growing as the dial pad rolls out, may put part of it
    // off screen: it pushes against the edge, so a window at the top grows downward.
    const keep = () => {
      if (!held.current) moveTo(current.current);
    };
    window.addEventListener('resize', keep);
    const growth = element.current === null ? undefined : new ResizeObserver(keep);
    if (element.current !== null) growth?.observe(element.current);
    return () => {
      window.removeEventListener('resize', keep);
      growth?.disconnect();
    };
  }, [enabled, moveTo, reset, element]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!enabled || event.button !== 0) return;
    // Menus render elsewhere in the page but sit inside the title bar in React, so their
    // events arrive here too. Only a press on the title bar itself starts a drag.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
    // The title bar's buttons stay buttons.
    if (event.target instanceof Element && event.target.closest('button:not([data-move])')) return;
    drag.current = { x: event.clientX, y: event.clientY, from: current.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current;
    if (start === undefined) return;
    moveTo({
      x: start.from.x + event.clientX - start.x,
      y: start.from.y + event.clientY - start.y,
    });
  };
  const onPointerUp = () => {
    drag.current = undefined;
  };

  const onHandleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!enabled) return;
    const step = event.shiftKey ? moveStepLarge : moveStep;
    const moves: Readonly<Record<string, Offset>> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = moves[event.key];
    if (move === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    moveTo({ x: current.current.x + move.x, y: current.current.y + move.y });
  };

  return {
    offset,
    reset,
    nudge,
    hold,
    dragHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    onHandleKeyDown,
  };
}

/**
 * Whether the screen is phone-sized, where the phone fills the width and stays docked.
 *
 * @returns True below the `sm` breakpoint, 640 pixels.
 */
export function usePhoneScreen(): boolean {
  const [small, setSmall] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width: 639.98px)');
    const update = () => setSmall(query.matches);
    queueMicrotask(update);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return small;
}
