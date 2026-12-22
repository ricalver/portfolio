/**
 * Unit tests for the Content-Security-Policy value. The security suite checks the headers the
 * built server really sends.
 *
 * @packageDocumentation
 */

import { contentSecurityPolicy } from '@/lib/security-headers';

describe('contentSecurityPolicy', () => {
  it('allows eval in development only', () => {
    expect(contentSecurityPolicy('development')).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy('production')).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(undefined)).not.toContain("'unsafe-eval'");
  });
});
