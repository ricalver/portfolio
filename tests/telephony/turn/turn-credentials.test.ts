// @vitest-environment node
import { defaultTurnUrls, turnIceServer, turnUrls } from '@/lib/voice/turn';
import { bridgeSettings, tokenSettings, turnSettings } from '../../../config/voice.ts';

const secret = new TextEncoder().encode('x'.repeat(32));
const visitor = '0123456789abcdef0123456789abcdef';

describe('turnIceServer', () => {
  it('makes credentials in the TURN REST API scheme coturn checks', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const server = turnIceServer(secret, defaultTurnUrls, visitor, now);
    const expiry = now.getTime() / 1000 + turnSettings.credentialSeconds;
    expect(server).toEqual({
      urls: defaultTurnUrls,
      username: `${expiry}:${visitor}`,
      // Worked out separately with Python's hmac, as tests/telephony's turn_client.py does.
      credential: 'DLx5kHEbUdgngmg4r/paMe/ttSY=',
    });
  });

  it('lasts long enough for a call token to wait and the longest call', () => {
    expect(turnSettings.credentialSeconds).toBeGreaterThanOrEqual(
      tokenSettings.lifetimeSeconds + bridgeSettings.maxCallSeconds,
    );
  });
});

describe('turnUrls', () => {
  it('reads a comma-separated list', () => {
    expect(turnUrls(' turn:a.example:3478 , turns:a.example:5349 ')).toEqual([
      'turn:a.example:3478',
      'turns:a.example:5349',
    ]);
  });

  it('falls back to the local relay', () => {
    expect(turnUrls(undefined)).toEqual(defaultTurnUrls);
    expect(turnUrls(' , ')).toEqual(defaultTurnUrls);
  });

  it('reaches the local relay by IP, since Windows resolves localhost to ::1 first', () => {
    for (const url of defaultTurnUrls)
      expect(url).toMatch(/^turn:127\.0\.0\.1:3478\?transport=(udp|tcp)$/);
  });
});
