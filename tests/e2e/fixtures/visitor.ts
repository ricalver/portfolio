/**
 * Lets a test be a visitor of its own on a local server.
 *
 * @packageDocumentation
 */

import { randomInt } from 'node:crypto';

/**
 * Headers that name a new, random visitor. The site limits each visitor by the address
 * Cloudflare puts in `CF-Connecting-IP`; on a local server, requests without it all count as one
 * visitor, so tests would use up each other's limits. The site counts an IPv6 visitor by the
 * first four groups, so those are the ones that vary.
 *
 * Only for local runs: Cloudflare decides this header itself on the live site.
 *
 * @returns The header to send with every request of one visitor.
 */
export function newVisitor(): Record<string, string> {
  const part = () => randomInt(1, 0xffff).toString(16);
  return { 'cf-connecting-ip': `2001:db8:${part()}:${part()}::1` };
}
