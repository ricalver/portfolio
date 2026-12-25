// @vitest-environment node
/**
 * Unit tests for `POST /api/voice/token`: off by default, same-site only, limited per visitor.
 *
 * @packageDocumentation
 */

import { decodeJwt } from 'jose';
import { POST } from '@/app/api/voice/token/route';
import { tokenSettings } from '@portfolio/config/voice';

const site = 'http://localhost:3000';
let visitors = 0;
/** A new visitor's address, so one test's tokens never count against another's. */
const newVisitor = () => `198.51.100.${(visitors += 1)}`;

function post(headers: Record<string, string> = {}) {
  return POST(
    new Request(`${site}/api/voice/token`, {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: site,
        'cf-connecting-ip': newVisitor(),
        ...headers,
      },
    }),
  );
}

describe('POST /api/voice/token', () => {
  afterEach(() => vi.unstubAllEnvs());

  describe('with voice on', () => {
    beforeEach(() => {
      vi.stubEnv('VOICE_ENABLED', 'true');
      vi.stubEnv('VOICE_TOKEN_SECRET', 'a-test-secret-that-is-long-enough-1234');
      vi.stubEnv('VOICE_TURN_SECRET', 'a-turn-secret-that-is-long-enough-12345');
      vi.stubEnv('VOICE_BRIDGE_URL', 'ws://localhost:8081/sip');
      vi.stubEnv('VOICE_TURN_URLS', 'turn:localhost:3478?transport=udp');
    });

    it('issues a token for the bridge', async () => {
      const response = await post();
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const body = await response.json();
      expect(body).toMatchObject({ status: 'ok', bridgeUrl: 'ws://localhost:8081/sip' });
      const claims = decodeJwt(body.token);
      expect(claims.aud).toBe(tokenSettings.audience);
      // The visitor is named by a hash, never by their address.
      expect(claims.sub).toMatch(/^[0-9a-f]{32}$/);
    });

    it('gives TURN credentials for the same visitor, good for one call', async () => {
      const body = await (await post()).json();
      const claims = decodeJwt(body.token);
      expect(body.iceServers).toEqual([
        {
          urls: ['turn:localhost:3478?transport=udp'],
          username: expect.stringMatching(new RegExp(`^\\d+:${claims.sub}$`)),
          credential: expect.stringMatching(/^[A-Za-z0-9+/]{27}=$/),
        },
      ]);
      const expiry = Number(body.iceServers[0].username.split(':')[0]);
      expect(expiry).toBeGreaterThan(Number(claims.exp));
      expect(JSON.stringify(body)).not.toContain('198.51.100.');
    });

    it('refuses a request from another site', async () => {
      expect((await post({ origin: 'https://evil.example' })).status).toBe(403);
      expect((await post({ 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    });

    it('limits each visitor, and says how long to wait', async () => {
      const visitor = newVisitor();
      for (let count = 0; count < tokenSettings.maxPerVisitor; count += 1) {
        expect((await post({ 'cf-connecting-ip': visitor })).status).toBe(200);
      }
      const refused = await post({ 'cf-connecting-ip': visitor });
      expect(refused.status).toBe(429);
      const wait = Number(refused.headers.get('retry-after'));
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(tokenSettings.visitorWindowSeconds);
      expect(await refused.json()).toEqual({ status: 'wait', waitSeconds: wait });
      // Someone else is not held up.
      expect((await post()).status).toBe(200);
    });
  });

  it('is not found while voice is off', async () => {
    vi.stubEnv('VOICE_ENABLED', '');
    expect((await post()).status).toBe(404);
  });
});
