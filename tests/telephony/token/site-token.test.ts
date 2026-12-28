// @vitest-environment node
import { decodeJwt, decodeProtectedHeader, jwtVerify } from 'jose';
import { signCallToken, visitorSubject, voiceSettings } from '@/lib/voice/token';
import { tokenSettings } from '@portfolio/config/voice';

const { lifetimeSeconds, minSecretBytes } = tokenSettings;

const secret = 'x'.repeat(minSecretBytes);

describe('voiceSettings', () => {
  it('is off unless VOICE_ENABLED is true', () => {
    const secrets = { VOICE_TOKEN_SECRET: secret, VOICE_TURN_SECRET: secret };
    expect(voiceSettings(secrets)).toEqual({ enabled: false });
    expect(voiceSettings({ ...secrets, VOICE_ENABLED: '1' })).toEqual({ enabled: false });
    expect(voiceSettings({ ...secrets, VOICE_ENABLED: 'true' }).enabled).toBe(true);
  });

  it('is off without long enough secrets for the bridge and the relay', () => {
    const on = { VOICE_ENABLED: 'true' };
    expect(voiceSettings(on)).toEqual({ enabled: false });
    expect(
      voiceSettings({ ...on, VOICE_TOKEN_SECRET: 'short', VOICE_TURN_SECRET: secret }),
    ).toEqual({ enabled: false });
    expect(voiceSettings({ ...on, VOICE_TOKEN_SECRET: secret })).toEqual({ enabled: false });
    expect(
      voiceSettings({ ...on, VOICE_TOKEN_SECRET: secret, VOICE_TURN_SECRET: 'short' }),
    ).toEqual({ enabled: false });
  });

  it('reads the secrets, the bridge address and the relay addresses', () => {
    const settings = voiceSettings({
      VOICE_ENABLED: 'true',
      VOICE_TOKEN_SECRET: secret,
      VOICE_TURN_SECRET: 'y'.repeat(minSecretBytes),
      VOICE_BRIDGE_URL: 'wss://rcalvert.dev/sip',
      VOICE_TURN_URLS: 'turn:turn.rcalvert.dev:3478',
    });
    expect(settings).toMatchObject({
      enabled: true,
      bridgeUrl: 'wss://rcalvert.dev/sip',
      turn: { urls: ['turn:turn.rcalvert.dev:3478'] },
    });
  });
});

describe('signCallToken', () => {
  const key = new TextEncoder().encode(secret);

  it('signs the claims the bridge checks', async () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const { token, expiresAt } = await signCallToken(key, '203.0.113.7', now);
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'JWT' });
    const claims = decodeJwt(token);
    expect(claims).toMatchObject({
      iss: tokenSettings.issuer,
      aud: tokenSettings.audience,
      sub: visitorSubject(key, '203.0.113.7'),
    });
    expect(JSON.stringify(claims)).not.toContain('203.0.113.7');
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(lifetimeSeconds);
    expect(expiresAt).toBe('2026-12-21T12:01:00.000Z');
    await expect(
      jwtVerify(token, key, {
        issuer: tokenSettings.issuer,
        audience: tokenSettings.audience,
        currentDate: now,
      }),
    ).resolves.toBeDefined();
  });

  it('gives every token its own id', async () => {
    const ids = await Promise.all([signCallToken(key, 'a'), signCallToken(key, 'a')]);
    const [one, two] = ids.map(({ token }) => decodeJwt(token).jti);
    expect(one).toBeTruthy();
    expect(one).not.toBe(two);
  });
});

describe('visitorSubject', () => {
  const key = new TextEncoder().encode(secret);

  it('names the same visitor the same way, and different visitors differently', () => {
    expect(visitorSubject(key, '203.0.113.7')).toBe(visitorSubject(key, '203.0.113.7'));
    expect(visitorSubject(key, '203.0.113.7')).not.toBe(visitorSubject(key, '203.0.113.8'));
    expect(visitorSubject(key, '203.0.113.7')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('depends on the secret, so an address cannot be looked up from it', () => {
    const other = new TextEncoder().encode('y'.repeat(minSecretBytes));
    expect(visitorSubject(key, '203.0.113.7')).not.toBe(visitorSubject(other, '203.0.113.7'));
  });
});
