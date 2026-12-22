/**
 * Call tokens for the browser phone. The site signs a short-lived JWT (HS256) with the secret it
 * shares with the SIP bridge (`apps/sip-bridge`); the browser hands it to the bridge when it
 * opens the call's WebSocket, and the bridge admits each token once.
 *
 * The claims must match `apps/sip-bridge/src/token.ts`: `iss` {@link tokenIssuer}, `aud`
 * {@link tokenAudience}, `iat`, `exp`, a unique `jti`, and `sub`, which names the visitor
 * without their IP address (see {@link visitorSubject}) so the bridge can hold each visitor to
 * one call at a time.
 *
 * @packageDocumentation
 */

import { createHmac, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { turnUrls } from './turn';
import { bridgeUrl } from './bridge';

/** Who signs call tokens: this site. */
export const tokenIssuer = 'portfolio-web';
/** Who call tokens are for: the SIP bridge. */
export const tokenAudience = 'sip-bridge';
/** How long a token may wait before the browser uses it, in seconds. */
export const tokenLifetimeSeconds = 60;
/** The shortest secret accepted, in bytes: HS256 wants at least 256 bits. */
export const minSecretBytes = 32;

/** Where the browser phone's audio is relayed, and the secret its credentials are signed with. */
export interface TurnSettings {
  /** The secret shared with coturn. */
  readonly secret: Uint8Array;
  /** The relay's `turn:` addresses. */
  readonly urls: readonly string[];
}

/** The voice settings, from the server's environment. */
export type VoiceSettings =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly secret: Uint8Array;
      readonly bridgeUrl: string;
      readonly turn: TurnSettings;
    };

/**
 * Reads the voice settings. The phone is on only when `VOICE_ENABLED` is `true` and both
 * secrets, the bridge's and the relay's, are long enough, so production stays off until the
 * voice stack is deployed (M3). The phone sends audio only through the relay, so without it
 * there is no call.
 *
 * @param env - The environment, `process.env` by default.
 */
export function voiceSettings(
  env: Readonly<Record<string, string | undefined>> = process.env,
): VoiceSettings {
  const encoder = new TextEncoder();
  const secret = encoder.encode(env.VOICE_TOKEN_SECRET ?? '');
  const turnSecret = encoder.encode(env.VOICE_TURN_SECRET ?? '');
  if (
    env.VOICE_ENABLED !== 'true' ||
    secret.byteLength < minSecretBytes ||
    turnSecret.byteLength < minSecretBytes
  ) {
    return { enabled: false };
  }
  return {
    enabled: true,
    secret,
    bridgeUrl: bridgeUrl(env.VOICE_BRIDGE_URL),
    turn: { secret: turnSecret, urls: turnUrls(env.VOICE_TURN_URLS) },
  };
}

/** A signed call token and when it expires. */
export interface CallToken {
  /** The JWT. */
  readonly token: string;
  /** When it stops being accepted, as an ISO 8601 time. */
  readonly expiresAt: string;
}

/**
 * Names a visitor for the token's `sub` without putting their IP address in it: an HMAC of the
 * address with the token secret, so a token in a log can't be traced back to an address.
 *
 * @param secret - The secret shared with the bridge.
 * @param visitor - The visitor's IP address, or `unknown`.
 * @returns 32 hex characters.
 */
export function visitorSubject(secret: Uint8Array, visitor: string): string {
  return createHmac('sha256', secret).update(`visitor:${visitor}`).digest('hex').slice(0, 32);
}

/**
 * Signs a call token for one call.
 *
 * @param secret - The secret shared with the bridge.
 * @param visitor - Who the call is for: their IP address, or `unknown`.
 * @param now - The current time, for tests.
 */
export async function signCallToken(
  secret: Uint8Array,
  visitor: string,
  now: Date = new Date(),
): Promise<CallToken> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expires = issuedAt + tokenLifetimeSeconds;
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(tokenIssuer)
    .setAudience(tokenAudience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expires)
    .setJti(randomUUID())
    .setSubject(visitorSubject(secret, visitor))
    .sign(secret);
  return { token, expiresAt: new Date(expires * 1000).toISOString() };
}
