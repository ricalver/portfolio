/**
 * The running site's `POST /api/voice/token`: what it hands out has the values in
 * `config/voice.json`, and it stops at the visitor's limit.
 *
 * Needs the voice stack (`pnpm call:up`), and runs with `pnpm e2e:call`.
 *
 * Variations: none. No browser is involved, so each project does the same.
 *
 * @packageDocumentation
 */

import { bridgeSettings, tokenSettings, turnSettings } from '@portfolio/config/voice';
import { decodeJwt } from 'jose';
import { expect, test } from '@portfolio/e2e/fixtures/api-logging';
import { newVisitor } from '@portfolio/e2e/fixtures/visitor';

test.describe('call tokens @sip', () => {
  /**
   * Steps:
   * 1. Ask for a call token.
   * 2. Check its issuer, audience and lifetime, the bridge's path, and how long the relay's
   *    credentials last.
   */
  test('a token and its relay credentials last as long as configured', async ({ request }) => {
    const response = await request.post('/api/voice/token', { headers: newVisitor() });
    expect(response.status()).toBe(200);
    const { token, bridgeUrl, iceServers } = await response.json();

    const { iss, aud, iat = 0, exp = 0 } = decodeJwt(token);
    expect({ iss, aud, lifetime: exp - iat }).toEqual({
      iss: tokenSettings.issuer,
      aud: tokenSettings.audience,
      lifetime: tokenSettings.lifetimeSeconds,
    });
    expect(new URL(bridgeUrl).pathname).toBe(bridgeSettings.path);
    const [expiry] = iceServers[0].username.split(':');
    // The two are signed one after the other, so a second may pass in between.
    expect(Number(expiry) - iat - turnSettings.credentialSeconds).toBeLessThanOrEqual(1);
    expect(Number(expiry) - iat - turnSettings.credentialSeconds).toBeGreaterThanOrEqual(0);
  });

  /**
   * Steps:
   * 1. Ask for as many tokens as one visitor may have. Each is handed out.
   * 2. Ask for one more. Check it is refused, with a wait no longer than the window.
   * 3. Ask as another visitor. Check they are not held up.
   */
  test('a visitor gets so many tokens and no more', async ({ request }) => {
    const headers = newVisitor();
    const ask = async (as = headers) => request.post('/api/voice/token', { headers: as });
    for (let count = 0; count < tokenSettings.maxPerVisitor; count += 1) {
      expect((await ask()).status()).toBe(200);
    }
    const refused = await ask();
    expect(refused.status()).toBe(429);
    const wait = Number(refused.headers()['retry-after']);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(tokenSettings.visitorWindowSeconds);
    expect((await ask(newVisitor())).status()).toBe(200);
  });
});
