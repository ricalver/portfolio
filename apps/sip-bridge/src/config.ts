/**
 * The bridge's settings, read once at startup: `config/voice.json`, which the environment can
 * override. Every variable is listed in the README.
 *
 * @packageDocumentation
 */

import { randomBytes } from 'node:crypto';
import { bridgeSettings, callbackSettings, tokenSettings } from '@portfolio/config/voice';
import type { CallbackRules } from './policy.ts';

/** Environment variables, such as `process.env`. */
export type Env = Readonly<Record<string, string | undefined>>;

/** What the bridge needs to run. */
export interface BridgeConfig {
  /** The port the bridge listens on for browsers. */
  readonly port: number;
  /** Asterisk's SIP WebSocket, on the private network. */
  readonly asteriskUrl: string;
  /** The shared secret that signs call tokens; the site signs with the same one. */
  readonly tokenSecret: Uint8Array;
  /** The only extension a browser may call. */
  readonly extension: string;
  /** How many calls may run at once. More connections are turned away. */
  readonly maxCalls: number;
  /** How long a call may last, in seconds, before the bridge closes it. */
  readonly maxCallSeconds: number;
  /** How long a new connection may wait before its INVITE, in seconds. */
  readonly inviteWaitSeconds: number;
  /** How long a connection stays open after its call ends, for the last ACK or 200, in seconds. */
  readonly callEndGraceSeconds: number;
  /**
   * The call return app (ADR 0044): its extension, the delays allowed, and how long past the
   * delay a connection waits for the callback, in seconds.
   */
  readonly callback: CallbackRules & { readonly answerWindowSeconds: number };
}

const { minSecretBytes } = tokenSettings;

/**
 * Reads the configuration from `env`. An unset secret becomes a random one, so a bridge started
 * without settings accepts no token at all, rather than one signed with a known value.
 *
 * @param env - The environment, `process.env` by default.
 * @returns The configuration.
 * @throws Error when a number is not a positive integer or the secret is too short.
 */
export function readConfig(env: Env = process.env): BridgeConfig {
  const secret = env.VOICE_TOKEN_SECRET ?? '';
  const tokenSecret = secret ? new TextEncoder().encode(secret) : randomBytes(minSecretBytes);
  if (tokenSecret.byteLength < minSecretBytes) {
    throw new Error(`VOICE_TOKEN_SECRET must be at least ${minSecretBytes} bytes.`);
  }
  return {
    port: positiveInt(env, 'BRIDGE_PORT', bridgeSettings.port),
    asteriskUrl: env.ASTERISK_WS_URL || bridgeSettings.asteriskUrl,
    tokenSecret,
    extension: env.IVR_EXTENSION || bridgeSettings.extension,
    maxCalls: positiveInt(env, 'BRIDGE_MAX_CALLS', bridgeSettings.maxCalls),
    maxCallSeconds: positiveInt(env, 'BRIDGE_MAX_CALL_SECONDS', bridgeSettings.maxCallSeconds),
    inviteWaitSeconds: positiveInt(
      env,
      'BRIDGE_INVITE_WAIT_SECONDS',
      bridgeSettings.inviteWaitSeconds,
    ),
    callEndGraceSeconds: positiveInt(
      env,
      'BRIDGE_CALL_END_GRACE_SECONDS',
      bridgeSettings.callEndGraceSeconds,
    ),
    callback: callbackSettings,
  };
}

function positiveInt(env: Env, name: string, fallback: number): number {
  const value = env[name];
  if (!value) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw new Error(`${name} must be a positive whole number, not "${value}".`);
  }
  return Number(value);
}
