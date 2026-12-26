/**
 * Lets any part of a page open the phone without holding a reference to it, such as a "Call us"
 * button far from the widget.
 *
 * @packageDocumentation
 */

const requested = 'sip-phone:open-requested';

/** A request made before the widget was there to hear it: the widget often loads after the page. */
let waiting = false;

/** Asks the phone to open. If it hasn't loaded yet, it opens once it has. */
export function requestPhoneOpen(): void {
  waiting = true;
  window.dispatchEvent(new Event(requested));
}

/**
 * Runs `open` for each {@link requestPhoneOpen}, including one still waiting.
 *
 * @param open - Opens the phone.
 * @returns Stops listening.
 */
export function onPhoneOpenRequest(open: () => void): () => void {
  const answer = () => {
    if (!waiting) return;
    waiting = false;
    open();
  };
  answer();
  window.addEventListener(requested, answer);
  return () => window.removeEventListener(requested, answer);
}
