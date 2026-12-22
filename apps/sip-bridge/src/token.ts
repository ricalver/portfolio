/**
 * Call tokens. The site's `POST /api/voice/token` signs a short-lived JWT (HS256) with the
 * secret it shares with the bridge; the browser sends it in the WebSocket URL, and the bridge
 * checks it here before any SIP reaches Asterisk. Each token opens one connection only.
 *
 * The claims are the contract between the two apps: `iss` {@link tokenIssuer}, `aud`
 * {@link tokenAudience}, `iat`, `exp`, a unique `jti`, and `sub`, a hash of the visitor's IP
 * address, which lets the bridge hold each visitor to one call at a time.
 *
 * @packageDocumentation
 */

import { errors, jwtVerify } from 'jose';

/** Who signs call tokens: the site. */
export const tokenIssuer = 'portfolio-web';
/** Who call tokens are for: this bridge. */
export const tokenAudience = 'sip-bridge';
/** The oldest token accepted, in seconds, whatever its `exp` says. */
export const maxTokenAgeSeconds = 120;

/** The most used token ids remembered at once; past it, new tokens are refused, not forgotten. */
export const maxRememberedTokens = 10_000;

/**
 * Why a token was turned away. `stale` means it was signed before the bridge started, when its
 * use can't be known; `busy` means too many recent tokens to remember another.
 */
export type TokenProblem = 'missing' | 'expired' | 'invalid' | 'used' | 'stale' | 'busy';

/** The result of checking a token. */
export type TokenCheck =
  | {
      readonly ok: true;
      /** The token's `jti`. */
      readonly id: string;
      /** The token's `sub`, the visitor it was issued to; left out when it has none. */
      readonly visitor?: string;
    }
  | { readonly ok: false; readonly problem: TokenProblem };

/**
 * Checks call tokens and makes each one single-use. It remembers every token id it admits
 * until the token could no longer pass anyway, and it fails closed: it never forgets an id
 * early to make room (it refuses new tokens instead), and it refuses tokens signed before it
 * started, since a restart forgets which ones were used.
 */
export class TokenGate {
  readonly #secret: Uint8Array;
  readonly #startedAt: number;
  readonly #capacity: number;
  /** Token ids already used, with the time (ms) after which they can no longer pass. */
  readonly #used = new Map<string, number>();

  /**
   * @param secret - The secret shared with the site.
   * @param startedAt - When the bridge started.
   * @param capacity - The most token ids to remember at once.
   */
  constructor(
    secret: Uint8Array,
    startedAt: Date = new Date(),
    capacity: number = maxRememberedTokens,
  ) {
    this.#secret = secret;
    this.#startedAt = Math.floor(startedAt.getTime() / 1000);
    this.#capacity = capacity;
  }

  /**
   * Checks `token` and, when it is good, marks it used.
   *
   * @param token - The token from the WebSocket URL, or undefined when there was none.
   * @param now - The current time, for tests.
   * @returns The token's id, or why it was refused.
   */
  async admit(token: string | undefined, now: Date = new Date()): Promise<TokenCheck> {
    if (!token) return { ok: false, problem: 'missing' };
    let id: string | undefined;
    let issuedAt = 0;
    let visitor: string | undefined;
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
      issuedAt = payload.iat ?? 0;
      visitor = typeof payload.sub === 'string' ? payload.sub : undefined;
    } catch (error) {
      return { ok: false, problem: error instanceof errors.JWTExpired ? 'expired' : 'invalid' };
    }
    if (!id || id.length > 128) return { ok: false, problem: 'invalid' };
    if (issuedAt < this.#startedAt) return { ok: false, problem: 'stale' };
    this.#forgetExpired(now.getTime());
    if (this.#used.has(id)) return { ok: false, problem: 'used' };
    if (this.#used.size >= this.#capacity) return { ok: false, problem: 'busy' };
    this.#used.set(id, (issuedAt + maxTokenAgeSeconds) * 1000);
    return { ok: true, id, ...(visitor === undefined ? {} : { visitor }) };
  }

  /** How many token ids are remembered now. */
  get remembered(): number {
    return this.#used.size;
  }

  /** Forgets ids whose tokens are too old to pass the check again. */
  #forgetExpired(now: number): void {
    for (const [id, until] of this.#used) {
      if (until < now) this.#used.delete(id);
    }
  }
}
