// @vitest-environment node
/**
 * Unit tests for how a visitor is told apart from others by `CF-Connecting-IP`.
 *
 * @packageDocumentation
 */

import { visitorOf } from '@/lib/http';

const visitor = (address?: string) =>
  visitorOf({ headers: new Headers(address ? { 'cf-connecting-ip': address } : {}) });

describe('visitorOf', () => {
  it('names an IPv4 visitor by their address, however it is written', () => {
    expect(visitor('192.0.2.1')).toBe('192.0.2.1');
    expect(visitor('::ffff:192.0.2.1')).toBe('192.0.2.1');
  });

  it('treats one IPv6 /64 network as one visitor', () => {
    expect(visitor('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(visitor('2001:0DB8:1:2:ffff:ffff:ffff:ffff')).toBe(visitor('2001:db8:1:2::1'));
    expect(visitor('2001:db8:1:3::1')).not.toBe(visitor('2001:db8:1:2::1'));
  });

  it.each([undefined, 'nope', '192.0.2.1, 192.0.2.2', '0x7f.1'])(
    'puts everyone it cannot name (%j) together',
    (address) => {
      expect(visitor(address)).toBe('unknown');
    },
  );
});
