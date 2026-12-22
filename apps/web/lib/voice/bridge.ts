/**
 * Where browsers reach the SIP bridge. Kept apart from the token code so `next.config.ts` can
 * read it for the Content-Security-Policy without loading the signing library.
 *
 * @packageDocumentation
 */

/** The bridge on the local stack (`pnpm ivr:up`), used when `VOICE_BRIDGE_URL` is unset. */
export const defaultBridgeUrl = 'ws://localhost:8081/sip';

/**
 * Reads the bridge's WebSocket URL.
 *
 * @param value - `VOICE_BRIDGE_URL`; empty or unset means the local stack.
 * @returns The URL to give browsers.
 */
export function bridgeUrl(value: string | undefined): string {
  return value || defaultBridgeUrl;
}
