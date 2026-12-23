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

/**
 * Whether pages show the phone, and the bridge it calls. Static pages read this when the site is
 * built, so it needs only settings that may be in an image: the secrets reach the server later,
 * and without them `/api/voice/token` issues no call.
 *
 * @param env - The environment, `process.env` by default.
 * @returns The bridge's host name, or `undefined` for no phone unless `VOICE_ENABLED` is `true`.
 */
export function phoneBridgeHost(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  if (env.VOICE_ENABLED !== 'true') return undefined;
  return new URL(bridgeUrl(env.VOICE_BRIDGE_URL)).hostname;
}
