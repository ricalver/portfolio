// @vitest-environment node
import { decodeJwt, decodeProtectedHeader, jwtVerify } from 'jose';
import {
  minSecretBytes,
  signCallToken,
  tokenAudience,
  tokenIssuer,
  tokenLifetimeSeconds,
  voiceSettings,
} from './token';

const secret = 'x'.repeat(minSecretBytes);

describe('voiceSettings', () => {
  it('is off unless VOICE_ENABLED is true', () => {
    expect(voiceSettings({ VOICE_TOKEN_SECRET: secret })).toEqual({ enabled: false });
    expect(voiceSettings({ VOICE_ENABLED: '1', VOICE_TOKEN_SECRET: secret })).toEqual({
      enabled: false,
    });
  });

  it('is off without a long enough secret', () => {
    expect(voiceSettings({ VOICE_ENABLED: 'true' })).toEqual({ enabled: false });
    expect(voiceSettings({ VOICE_ENABLED: 'true', VOICE_TOKEN_SECRET: 'short' })).toEqual({
      enabled: false,
    });
  });

  it('reads the secret and the bridge address', () => {
    const settings = voiceSettings({
      VOICE_ENABLED: 'true',
      VOICE_TOKEN_SECRET: secret,
      VOICE_BRIDGE_URL: 'wss://rcalvert.dev/sip',
    });
    expect(settings).toMatchObject({ enabled: true, bridgeUrl: 'wss://rcalvert.dev/sip' });
  });
});

describe('signCallToken', () => {
  const key = new TextEncoder().encode(secret);

  it('signs the claims the bridge checks', async () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const { token, expiresAt } = await signCallToken(key, now);
    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'JWT' });
    const claims = decodeJwt(token);
    expect(claims).toMatchObject({ iss: tokenIssuer, aud: tokenAudience });
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(tokenLifetimeSeconds);
    expect(expiresAt).toBe('2026-12-21T12:01:00.000Z');
    await expect(
      jwtVerify(token, key, { issuer: tokenIssuer, audience: tokenAudience, currentDate: now }),
    ).resolves.toBeDefined();
  });

  it('gives every token its own id', async () => {
    const ids = await Promise.all([signCallToken(key), signCallToken(key)]);
    const [one, two] = ids.map(({ token }) => decodeJwt(token).jti);
    expect(one).toBeTruthy();
    expect(one).not.toBe(two);
  });
});
