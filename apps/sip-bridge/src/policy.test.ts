import { describe, expect, it } from 'vitest';
import { CallPolicy } from './policy.ts';
import type { Verdict } from './policy.ts';
import { sipRequest } from './test-messages.ts';

function status(verdict: Verdict): string | null {
  return verdict.forward ? null : (verdict.reply?.split('\r\n')[0] ?? null);
}

describe('CallPolicy', () => {
  it('forwards a call to the IVR and the requests that belong to it', () => {
    const policy = new CallPolicy('ivr');
    expect(policy.check(sipRequest('INVITE'))).toEqual({ forward: true });
    expect(policy.check(sipRequest('ACK', { toTag: 'a' }))).toEqual({ forward: true });
    expect(policy.check(sipRequest('INVITE', { toTag: 'a' }))).toEqual({ forward: true });
    expect(policy.check(sipRequest('BYE', { toTag: 'a' }))).toEqual({ forward: true });
  });

  it('forwards a retransmitted INVITE and a CANCEL of the call', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    expect(policy.check(sipRequest('INVITE'))).toEqual({ forward: true });
    expect(policy.check(sipRequest('CANCEL'))).toEqual({ forward: true });
  });

  it('forwards responses, such as a 200 to a BYE from Asterisk', () => {
    expect(new CallPolicy('ivr').check('SIP/2.0 200 OK\r\n\r\n')).toEqual({ forward: true });
  });

  it('refuses a call to any other extension with 403', () => {
    const verdict = new CallPolicy('ivr').check(sipRequest('INVITE', { user: '911' }));
    expect(status(verdict)).toBe('SIP/2.0 403 Forbidden');
  });

  it('refuses a second call on the same connection with 486', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE', { callId: 'first' }));
    expect(status(policy.check(sipRequest('INVITE', { callId: 'second' })))).toBe(
      'SIP/2.0 486 Busy Here',
    );
  });

  it.each(['REGISTER', 'MESSAGE', 'SUBSCRIBE', 'OPTIONS', 'INFO', 'REFER', 'PUBLISH'])(
    'refuses %s with 405',
    (method) => {
      const verdict = new CallPolicy('ivr').check(sipRequest(method));
      expect(status(verdict)).toBe('SIP/2.0 405 Method Not Allowed');
    },
  );

  it('refuses a BYE for a call this connection did not start with 481', () => {
    const policy = new CallPolicy('ivr');
    expect(status(policy.check(sipRequest('BYE', { toTag: 'a' })))).toBe(
      'SIP/2.0 481 Call/Transaction Does Not Exist',
    );
    policy.check(sipRequest('INVITE', { callId: 'mine' }));
    expect(status(policy.check(sipRequest('BYE', { callId: 'other', toTag: 'a' })))).toBe(
      'SIP/2.0 481 Call/Transaction Does Not Exist',
    );
  });

  it('drops a stray ACK without answering it', () => {
    expect(new CallPolicy('ivr').check(sipRequest('ACK', { toTag: 'a' }))).toEqual({
      forward: false,
      reply: null,
      reason: 'not this call',
    });
  });

  it('drops anything that is not SIP', () => {
    expect(new CallPolicy('ivr').check('{"hello":1}')).toEqual({
      forward: false,
      reply: null,
      reason: 'not SIP',
    });
  });
});
