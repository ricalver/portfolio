// @vitest-environment node
/**
 * Unit tests for the image settings in `next.config.ts`: the optimizer must still accept the
 * photo address the site uses, and nothing else from the same host.
 *
 * @packageDocumentation
 */

import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';
import nextConfig from './next.config';
import { site } from './lib/site';

const patterns = nextConfig.images?.remotePatterns ?? [];
const allowed = (url: string) => hasRemoteMatch([], patterns, new URL(url));

describe('image optimizer allowlist', () => {
  it('accepts the photo address the site uses', () => {
    expect(allowed(site.photoUrl)).toBe(true);
  });

  it('refuses the photo with any other query string', () => {
    expect(allowed(`${site.photoUrl}&x=1`)).toBe(false);
    expect(allowed('https://avatars.githubusercontent.com/u/26770808?s=96')).toBe(false);
    expect(allowed('https://avatars.githubusercontent.com/u/26770808')).toBe(false);
  });
});
