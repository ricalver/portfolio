/**
 * TURN credentials for the browser phone. Its audio goes through the coturn relay
 * (`deploy/ivr/coturn`, ADR 0031), which takes credentials in the TURN REST API scheme
 * (coturn's `use-auth-secret`): the user name is `<expiry>:<visitor>`, in Unix seconds, and the
 * password is the Base64 HMAC-SHA1 of that name with the secret the site shares with coturn.
 * coturn checks the HMAC and refuses the name once its time is up, so nothing is stored.
 *
 * `tests/telephony/telephony_harness/turn_client.py` makes credentials the same way.
 *
 * @packageDocumentation
 */

import { createHmac } from 'node:crypto';
import { turnSettings } from '../../../../config/voice';

// A call token's lifetime, plus the bridge's longest call, plus a margin. coturn also ends every
// allocation by then (`max-allocate-lifetime`).
const { credentialSeconds } = turnSettings;

/**
 * The relay's addresses when `VOICE_TURN_URLS` is unset: the local stack, UDP then TCP. By IP,
 * not `localhost`: Windows resolves `localhost` to `::1` first, a browser's TURN client tries
 * only that, and the stack publishes the relay on 127.0.0.1.
 */
export const defaultTurnUrls: readonly string[] = [
  'turn:127.0.0.1:3478?transport=udp',
  'turn:127.0.0.1:3478?transport=tcp',
];

/** One entry of `RTCConfiguration.iceServers`, as the browser phone passes it to JsSIP. */
export interface IceServer {
  /** The relay's `turn:` addresses. */
  readonly urls: readonly string[];
  /** `<expiry>:<visitor>`. */
  readonly username: string;
  /** The HMAC of {@link IceServer.username}. */
  readonly credential: string;
}

/**
 * Reads the relay's addresses from a comma-separated list, such as `VOICE_TURN_URLS`.
 *
 * @param value - The list; unset or blank gives {@link defaultTurnUrls}.
 */
export function turnUrls(value: string | undefined): readonly string[] {
  const urls = (value ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url !== '');
  return urls.length > 0 ? urls : defaultTurnUrls;
}

/**
 * Makes TURN credentials for one visitor, good for `credentialSeconds` (`config/voice.json`).
 *
 * @param secret - The secret shared with coturn.
 * @param urls - The relay's addresses.
 * @param visitor - Who the credentials are for, without their IP address: the call token's `sub`.
 * @param now - The current time, for tests.
 */
export function turnIceServer(
  secret: Uint8Array,
  urls: readonly string[],
  visitor: string,
  now: Date = new Date(),
): IceServer {
  const expiry = Math.floor(now.getTime() / 1000) + credentialSeconds;
  const username = `${expiry}:${visitor}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return { urls, username, credential };
}
