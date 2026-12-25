import { describe, expect, it } from 'vitest';
import { readConfig } from '../../../apps/sip-bridge/src/config.ts';
import { bridgeSettings, tokenSettings } from '../../../config/voice.ts';

const { minSecretBytes } = tokenSettings;
const secret = 'x'.repeat(minSecretBytes);

describe('readConfig', () => {
  it('takes its defaults from config/voice.json', () => {
    const config = readConfig({ VOICE_TOKEN_SECRET: secret });
    expect(config).toMatchObject({
      port: bridgeSettings.port,
      asteriskUrl: 'ws://asterisk:8088/ws',
      extension: bridgeSettings.extension,
      maxCalls: bridgeSettings.maxCalls,
      maxCallSeconds: bridgeSettings.maxCallSeconds,
      inviteWaitSeconds: bridgeSettings.inviteWaitSeconds,
      callEndGraceSeconds: bridgeSettings.callEndGraceSeconds,
    });
    expect(new TextDecoder().decode(config.tokenSecret)).toBe(secret);
  });

  it('reads every setting', () => {
    const config = readConfig({
      VOICE_TOKEN_SECRET: secret,
      BRIDGE_PORT: '9000',
      ASTERISK_WS_URL: 'ws://ivr:8088/ws',
      IVR_EXTENSION: 'demo',
      BRIDGE_MAX_CALLS: '1',
      BRIDGE_MAX_CALL_SECONDS: '30',
      BRIDGE_INVITE_WAIT_SECONDS: '5',
      BRIDGE_CALL_END_GRACE_SECONDS: '2',
    });
    expect(config).toMatchObject({
      port: 9000,
      asteriskUrl: 'ws://ivr:8088/ws',
      extension: 'demo',
      maxCalls: 1,
      maxCallSeconds: 30,
      inviteWaitSeconds: 5,
      callEndGraceSeconds: 2,
    });
  });

  it('uses a random secret when none is set, so no known token works', () => {
    const one = readConfig({}).tokenSecret;
    const two = readConfig({}).tokenSecret;
    expect(one.byteLength).toBe(minSecretBytes);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(false);
  });

  it('refuses a short secret', () => {
    expect(() => readConfig({ VOICE_TOKEN_SECRET: 'short' })).toThrow(/at least 32 bytes/);
  });

  it.each(['0', '-1', '2.5', 'many'])('refuses BRIDGE_MAX_CALLS=%s', (value) => {
    expect(() => readConfig({ VOICE_TOKEN_SECRET: secret, BRIDGE_MAX_CALLS: value })).toThrow(
      /BRIDGE_MAX_CALLS/,
    );
  });
});
