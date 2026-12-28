/**
 * Which browsers the phone hasn't been tested in.
 *
 * @packageDocumentation
 */

/** The parts of `navigator` that tell browsers apart; tests pass their own. */
export type BrowserHints = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>;

/**
 * Whether the browser runs on Safari's engine: Safari itself, and every browser on an iPhone or
 * iPad. It may refuse to play a call's sound while the page isn't using the microphone.
 *
 * @param browser - The browser's `navigator`.
 * @returns True for Safari and for browsers on iOS and iPadOS.
 */
export function isSafariEngine({ userAgent, maxTouchPoints }: BrowserHints): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // An iPad asks for desktop sites as a Mac does; no Mac has a touch screen.
  if (/Macintosh/.test(userAgent) && maxTouchPoints > 1) return true;
  return /Version\/[\d.]+.* Safari\//.test(userAgent) && !/Chrom(e|ium)|Android/.test(userAgent);
}
