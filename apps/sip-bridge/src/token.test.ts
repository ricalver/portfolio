import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { TokenGate, tokenAudience, tokenIssuer } from './token.ts';

const secret = new TextEncoder().encode('a-test-secret-that-is-long-enough-1234');
const now = new Date('2026-12-21T12:00:00Z');
const seconds = Math.floor(now.getTime() / 1000);

function token(overrides: {
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
  jti?: string;
}) {
  const { iss = tokenIssuer, aud = tokenAudience, iat = seconds, exp = seconds + 60 } = overrides;
  const jwt = new SignJWT({}).setProtectedHeader({ alg: 'HS256' });
  jwt.setIssuer(iss).setAudience(aud).setIssuedAt(iat).setExpirationTime(exp);
  if (overrides.jti !== '') jwt.setJti(overrides.jti ?? 'call-1');
  return jwt.sign(secret);
}

describe('TokenGate', () => {
  it('admits a good token once', async () => {
    const gate = new TokenGate(secret);
    const good = await token({});
    expect(await gate.admit(good, now)).toEqual({ ok: true, id: 'call-1' });
    expect(await gate.admit(good, now)).toEqual({ ok: false, problem: 'used' });
  });

  it('refuses a missing token', async () => {
    expect(await new TokenGate(secret).admit(null, now)).toEqual({
      ok: false,
      problem: 'missing',
    });
  });

  it('refuses an expired token', async () => {
    const old = await token({ iat: seconds - 90, exp: seconds - 30 });
    expect(await new TokenGate(secret).admit(old, now)).toEqual({ ok: false, problem: 'expired' });
  });

  it('refuses a token older than the limit even if its exp is far off', async () => {
    const long = await token({ iat: seconds - 600, exp: seconds + 3600 });
    expect((await new TokenGate(secret).admit(long, now)).ok).toBe(false);
  });

  it.each([
    ['another issuer', { iss: 'someone-else' }],
    ['another audience', { aud: 'asterisk' }],
    ['no id', { jti: '' }],
  ])('refuses a token with %s', async (_name, overrides) => {
    expect(await new TokenGate(secret).admit(await token(overrides), now)).toEqual({
      ok: false,
      problem: 'invalid',
    });
  });

  it('refuses a token signed with another secret', async () => {
    const other = new TokenGate(new TextEncoder().encode('another-secret-that-is-long-enough-99'));
    expect(await other.admit(await token({}), now)).toEqual({ ok: false, problem: 'invalid' });
  });

  it('refuses an unsigned token', async () => {
    const [header, payload] = (await token({})).split('.');
    const none = `${btoa('{"alg":"none"}').replace(/=+$/, '')}.${payload}.`;
    expect(header).toBeDefined();
    expect(await new TokenGate(secret).admit(none, now)).toEqual({
      ok: false,
      problem: 'invalid',
    });
  });
});
