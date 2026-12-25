/**
 * Unit tests for the Content-Security-Policy value. The security suite checks the headers the
 * built server really sends.
 *
 * @packageDocumentation
 */

import { contentSecurityPolicy, securityHeaders } from '@/lib/security-headers';

describe('contentSecurityPolicy', () => {
  it('allows eval in development only', () => {
    expect(contentSecurityPolicy('development')).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy('production')).not.toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(undefined)).not.toContain("'unsafe-eval'");
  });

  it("lets the phone reach the local stack's bridge when no bridge is set", () => {
    expect(contentSecurityPolicy('production')).toContain(
      "connect-src 'self' ws://localhost:8081 wss:;",
    );
  });

  it('lists the configured bridge by its origin only', () => {
    const policy = contentSecurityPolicy('production', 'wss://phone.example.com/sip');
    expect(policy).toContain("connect-src 'self' wss://phone.example.com wss:;");
  });

  it('lets the phone reach other SIP servers over secure WebSockets only', () => {
    const connect = contentSecurityPolicy('production')
      .split('; ')
      .find((directive) => directive.startsWith('connect-src'));
    expect(connect?.split(' ')).toContain('wss:');
    expect(connect?.split(' ')).not.toContain('ws:');
  });
});

describe('securityHeaders', () => {
  it('allows the microphone on this site only, and no other device', () => {
    const policy = securityHeaders('production').find((h) => h.key === 'Permissions-Policy');
    expect(policy?.value).toContain('microphone=(self)');
    expect(policy?.value).toContain('camera=()');
  });
});
