import { describe, expect, it } from 'vitest';
import { header, inDialog, parseSip, replyTo, uriUser } from './sip.ts';
import type { SipRequest } from './sip.ts';
import { sipRequest } from './test-messages.ts';

function request(text: string): SipRequest {
  const message = parseSip(text);
  if (message?.kind !== 'request') throw new Error('not a request');
  return message;
}

describe('parseSip', () => {
  it('reads a request line and its headers', () => {
    const invite = request(sipRequest('INVITE', { callId: 'abc' }));
    expect(invite.method).toBe('INVITE');
    expect(invite.uri).toBe('sip:ivr@bridge.invalid');
    expect(header(invite, 'Call-ID')).toBe('abc');
  });

  it('reads a status line', () => {
    expect(parseSip('SIP/2.0 200 OK\r\nCall-ID: x\r\n\r\n')).toEqual({
      kind: 'response',
      status: 200,
    });
  });

  it('maps compact header names to full ones', () => {
    const invite = request('BYE sip:ivr@x SIP/2.0\r\ni: short\r\nt: <sip:ivr@x>;tag=1\r\n\r\n');
    expect(header(invite, 'call-id')).toBe('short');
    expect(inDialog(invite)).toBe(true);
  });

  it('keeps every Via in order', () => {
    const invite = request('INVITE sip:ivr@x SIP/2.0\r\nVia: one\r\nv: two\r\n\r\n');
    expect(invite.headers.get('via')).toEqual(['one', 'two']);
  });

  it.each(['', 'hello', 'GET / HTTP/1.1', 'INVITE sip:ivr@x SIP/3.0'])(
    'returns null for %j',
    (text) => {
      expect(parseSip(text)).toBeNull();
    },
  );
});

describe('uriUser', () => {
  it.each([
    ['sip:ivr@bridge.invalid', 'ivr'],
    ['sips:ivr@bridge.invalid;transport=ws', 'ivr'],
    ['sip:%69vr@x', 'ivr'],
    ['sip:bridge.invalid', null],
    ['tel:+15555550100', null],
  ])('reads %s as %s', (uri, user) => {
    expect(uriUser(uri)).toBe(user);
  });
});

describe('replyTo', () => {
  it('copies the transaction headers and tags the To', () => {
    const reply = replyTo(request(sipRequest('INVITE', { callId: 'c9' })), 403, 'Forbidden');
    expect(reply.startsWith('SIP/2.0 403 Forbidden\r\n')).toBe(true);
    expect(reply).toContain('Via: SIP/2.0/WSS abc.invalid;branch=z9hG4bK1\r\n');
    expect(reply).toContain('To: <sip:ivr@bridge.invalid>;tag=bridge\r\n');
    expect(reply).toContain('Call-ID: c9\r\n');
    expect(reply).toContain('CSeq: 1 INVITE\r\n');
    expect(reply.endsWith('Content-Length: 0\r\n\r\n')).toBe(true);
  });

  it('keeps an existing To tag', () => {
    const reply = replyTo(request(sipRequest('BYE', { toTag: 'ast' })), 481, 'Gone');
    expect(reply).toContain('To: <sip:ivr@bridge.invalid>;tag=ast\r\n');
  });
});
