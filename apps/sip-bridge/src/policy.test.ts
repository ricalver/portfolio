import { describe, expect, it } from 'vitest';
import { CallPolicy } from './policy.ts';
import type { Verdict } from './policy.ts';
import { sipRequest, sipResponse } from './test-messages.ts';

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

  it('forwards responses in the call, such as a 200 to a BYE from Asterisk', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    expect(policy.check(sipResponse('200 OK'))).toEqual({ forward: true });
  });

  it('drops a response outside the call', () => {
    const policy = new CallPolicy('ivr');
    expect(policy.check(sipResponse('200 OK'))).toEqual({
      forward: false,
      reply: null,
      reason: 'response outside the call',
    });
  });

  it('answers a malformed request with 400 and never throws', () => {
    const policy = new CallPolicy('ivr');
    let verdict: Verdict = { forward: true };
    expect(() => {
      verdict = policy.check(sipRequest('INVITE', { user: '%E0%A4%A' }));
    }).not.toThrow();
    expect(status(verdict)).toBe('SIP/2.0 400 Bad Request');
    expect(policy.calling).toBe(false);
  });

  it('refuses a frame that hides a second message, without forwarding either', () => {
    const two = sipRequest('INVITE') + sipRequest('OPTIONS', { callId: 'smuggled' });
    expect(status(new CallPolicy('ivr').check(two))).toBe('SIP/2.0 400 Bad Request');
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

  it('drops anything that is not SIP, with nothing to answer', () => {
    expect(new CallPolicy('ivr').check('{"hello":1}')).toEqual({
      forward: false,
      reply: null,
      reason: 'no end of headers',
    });
  });

  it('starts the call only once an INVITE to the IVR is forwarded', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE', { user: '911' }));
    expect(policy.calling).toBe(false);
    policy.check(sipRequest('INVITE'));
    expect(policy.calling).toBe(true);
  });
});
