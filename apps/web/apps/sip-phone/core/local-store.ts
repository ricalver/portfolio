/**
 * The phone's settings in `localStorage`. A browser that blocks site data throws on any use of
 * it; the phone then works with its defaults and forgets changes on reload.
 *
 * @packageDocumentation
 */

/**
 * Reads a saved setting.
 *
 * @param key - Its name, such as `sip-phone:look`.
 * @returns The saved text, or null when there is none or storage is blocked.
 */
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Saves a setting, or forgets it. Does nothing where storage is blocked or full.
 *
 * @param key - Its name, such as `sip-phone:look`.
 * @param value - The text to keep, or null to forget the setting.
 */
export function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // The setting still applies until the page is left.
  }
}
