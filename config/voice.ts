/**
 * The voice settings that more than one part of the project uses. The site signs call tokens, the
 * SIP bridge checks them and the tests do both, so each value is defined once, in `voice.json`.
 * The site's build and the bridge's image take it from there, and the Python tests read the same
 * file (`telephony_harness.config`).
 *
 * @packageDocumentation
 */

import bridge from '../apps/sip-bridge/package.json' with { type: 'json' };
import web from '../apps/web/package.json' with { type: 'json' };
import settings from './voice.json' with { type: 'json' };

/** Who signs call tokens (`iss`): the site, by its package name. */
export const tokenIssuer: string = web.name;
/** Who call tokens are for (`aud`): the SIP bridge, by its package name. */
export const tokenAudience: string = bridge.name;

/** Call tokens: how long they last, and how the bridge remembers the used ones. */
export const tokenSettings = settings.token;
/** The SIP bridge's address and limits. Its environment can override some (its README says which). */
export const bridgeSettings = settings.bridge;
/** Credentials for the TURN relay. */
export const turnSettings = settings.turn;
