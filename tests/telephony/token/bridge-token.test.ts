import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { TokenGate } from '@portfolio/sip-bridge/token';
import { tokenSettings } from '@portfolio/config/voice';

const secret = new TextEncoder().encode('a-test-secret-that-is-long-enough-1234');
const now = new Date('2026-12-21T12:00:00Z');
const seconds = Math.floor(now.getTime() / 1000);

const startedAt = new Date('2026-12-21T11:00:00Z');

function token(overrides: {
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
  jti?: string;
  sub?: string;
}) {
  const {
    iss = tokenSettings.issuer,
    aud = tokenSettings.audience,
    iat = seconds,
    exp = seconds + 60,
  } = overrides;
  const jwt = new SignJWT({}).setProtectedHeader({ alg: 'HS256' });
  jwt.setIssuer(iss).setAudience(aud).setIssuedAt(iat).setExpirationTime(exp);
  if (overrides.jti !== '') jwt.setJti(overrides.jti ?? 'call-1');
  if (overrides.sub) jwt.setSubject(overrides.sub);
  return jwt.sign(secret);
}

const gate = (capacity?: number) => new TokenGate(secret, startedAt, capacity);

describe('TokenGate', () => {
  it('admits a good token once', async () => {
    const tokens = gate();
    const good = await token({ sub: 'visitor-hash' });
    expect(await tokens.admit(good, now)).toEqual({
      ok: true,
      id: 'call-1',
      visitor: 'visitor-hash',
    });
    expect(await tokens.admit(good, now)).toEqual({ ok: false, problem: 'used' });
  });

  it('keeps a used token refused for as long as it could pass, then forgets it', async () => {
    const tokens = gate();
    const good = await token({ exp: seconds + 600 });
    await tokens.admit(good, now);
    const later = new Date(now.getTime() + 119_000);
    expect(await tokens.admit(good, later)).toEqual({ ok: false, problem: 'used' });
    await tokens.admit(
      await token({ jti: 'call-2', iat: seconds + 121, exp: seconds + 181 }),
      new Date(now.getTime() + 121_000),
    );
    expect(tokens.remembered).toBe(1);
  });

  it('refuses new tokens when full, rather than forgetting a used one', async () => {
    const tokens = gate(2);
    const first = await token({ jti: 'a' });
    await tokens.admit(first, now);
    await tokens.admit(await token({ jti: 'b' }), now);
    expect(await tokens.admit(await token({ jti: 'c' }), now)).toEqual({
      ok: false,
      problem: 'busy',
    });
    expect(await tokens.admit(first, now)).toEqual({ ok: false, problem: 'used' });
  });

  it('refuses a token signed before the bridge started, whose use it cannot know', async () => {
    const before = Math.floor(startedAt.getTime() / 1000) - 1;
    const early = await token({ iat: before, exp: before + 60 });
    const tokens = gate();
    expect(await tokens.admit(early, new Date(before * 1000 + 10_000))).toEqual({
      ok: false,
      problem: 'stale',
    });
  });

  it('refuses a missing token', async () => {
    expect(await gate().admit(undefined, now)).toEqual({
      ok: false,
      problem: 'missing',
    });
  });

  it('refuses an expired token', async () => {
    const old = await token({ iat: seconds - 90, exp: seconds - 30 });
    expect(await gate().admit(old, now)).toEqual({ ok: false, problem: 'expired' });
  });

  it('refuses a token older than the limit even if its exp is far off', async () => {
    const long = await token({ iat: seconds - 600, exp: seconds + 3600 });
    expect((await gate().admit(long, now)).ok).toBe(false);
  });

  it.each([
    ['another issuer', { iss: 'someone-else' }],
    ['another audience', { aud: 'asterisk' }],
    ['no id', { jti: '' }],
  ])('refuses a token with %s', async (_name, overrides) => {
    expect(await gate().admit(await token(overrides), now)).toEqual({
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
    expect(await gate().admit(none, now)).toEqual({
      ok: false,
      problem: 'invalid',
    });
  });
});
