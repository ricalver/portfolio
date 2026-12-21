/**
 * Call tokens. The site's `POST /api/voice/token` signs a short-lived JWT (HS256) with the
 * secret it shares with the bridge; the browser sends it in the WebSocket URL, and the bridge
 * checks it here before any SIP reaches Asterisk. Each token opens one connection only.
 *
 * The claims are the contract between the two apps: `iss` {@link tokenIssuer}, `aud`
 * {@link tokenAudience}, `iat`, `exp` and a unique `jti`.
 *
 * @packageDocumentation
 */

import { errors, jwtVerify } from 'jose';
import { LRUCache } from 'lru-cache';

/** Who signs call tokens: the site. */
export const tokenIssuer = 'portfolio-web';
/** Who call tokens are for: this bridge. */
export const tokenAudience = 'sip-bridge';
/** The oldest token accepted, in seconds, whatever its `exp` says. */
export const maxTokenAgeSeconds = 120;

/** Why a token was turned away. */
export type TokenProblem = 'missing' | 'expired' | 'invalid' | 'used';

/** The result of checking a token. */
export type TokenCheck = { ok: true; id: string } | { ok: false; problem: TokenProblem };

/**
 * Checks call tokens and remembers the ones already used, until they expire, so a token can't
 * be replayed for a second call.
 */
export class TokenGate {
  readonly #secret: Uint8Array;
  readonly #used = new LRUCache<string, true>({
    max: 10_000,
    ttl: maxTokenAgeSeconds * 1000,
  });

  /**
   * @param secret - The secret shared with the site.
   */
  constructor(secret: Uint8Array) {
    this.#secret = secret;
  }

  /**
   * Checks `token` and, when it is good, marks it used.
   *
   * @param token - The token from the WebSocket URL, or null when there was none.
   * @param now - The current time, for tests.
   * @returns The token's id, or why it was refused.
   */
  async admit(token: string | null, now: Date = new Date()): Promise<TokenCheck> {
    if (!token) return { ok: false, problem: 'missing' };
    let id: string | undefined;
    try {
      const { payload } = await jwtVerify(token, this.#secret, {
        algorithms: ['HS256'],
        issuer: tokenIssuer,
        audience: tokenAudience,
        maxTokenAge: maxTokenAgeSeconds,
        requiredClaims: ['exp', 'iat', 'jti'],
        currentDate: now,
      });
      id = payload.jti;
    } catch (error) {
      return { ok: false, problem: error instanceof errors.JWTExpired ? 'expired' : 'invalid' };
    }
    if (!id) return { ok: false, problem: 'invalid' };
    if (this.#used.has(id)) return { ok: false, problem: 'used' };
    this.#used.set(id, true);
    return { ok: true, id };
  }
}
