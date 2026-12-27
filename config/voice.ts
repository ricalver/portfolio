/**
 * The voice settings that more than one part of the project uses. The site signs call tokens, the
 * SIP bridge checks them and the tests do both, so each value is defined once, in `voice.json`.
 * The site's build and the bridge's image take it from there, and the Python tests read the same
 * file (`telephony_harness.config`).
 *
 * @packageDocumentation
 */

import settings from './voice.json' with { type: 'json' };

/** Call tokens: their issuer and audience, how long they last, and how the used ones are remembered. */
export const tokenSettings = settings.token;
/** The SIP bridge's address and limits. Its environment can override some (its README says which). */
export const bridgeSettings = settings.bridge;
/**
 * The call return app (ADR 0044): its extension, the delay a visitor may pick before it calls
 * back, and how long after that the bridge keeps the connection open for the callback.
 */
export const callbackSettings = settings.callback;
/** Credentials for the TURN relay. */
export const turnSettings = settings.turn;
/** The browser phone: how many minutes a call stays in its recent calls after it ends. */
export const phoneSettings = settings.phone;
