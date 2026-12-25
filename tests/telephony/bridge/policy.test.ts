import { describe, expect, it } from 'vitest';
import { CallPolicy } from '@portfolio/sip-bridge/policy';
import type { Verdict } from '@portfolio/sip-bridge/policy';
import {
  disguisedInvites,
  sipRequest,
  sipResponse,
} from '@portfolio/telephony-tests/sip/sip-messages';

/** The status line of the bridge's answer, `forward`, or `silent` when it drops the frame. */
function status(verdict: Verdict): string {
  if (verdict.forward) return 'forward';
  return verdict.reply?.split('\r\n')[0] ?? 'silent';
}

const forwarded = (text: string): Verdict => ({ forward: true, text });

describe('CallPolicy', () => {
  it('forwards a call to the IVR and the requests that belong to it', () => {
    const policy = new CallPolicy('ivr');
    for (const text of [
      sipRequest('INVITE'),
      sipRequest('ACK', { toTag: 'a' }),
      sipRequest('INVITE', { toTag: 'a', cseq: 2 }),
      sipRequest('ACK', { toTag: 'a', cseq: 2 }),
      sipRequest('BYE', { toTag: 'a', cseq: 3 }),
    ]) {
      expect(policy.check(text)).toEqual(forwarded(text));
    }
  });

  it('forwards a CANCEL of the call', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    expect(status(policy.check(sipRequest('CANCEL')))).toBe('forward');
  });

  describe('forwards nothing twice, since a WebSocket never retransmits (RFC 3261 17.1.1.2)', () => {
    it('refuses a repeated INVITE', () => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      expect(status(policy.check(sipRequest('INVITE')))).toBe('SIP/2.0 400 Bad Request');
    });

    it.each([
      ['a re-INVITE', sipRequest('INVITE', { toTag: 'a', cseq: 2 })],
      ['a CANCEL', sipRequest('CANCEL')],
    ])('refuses %s sent twice', (_name, text) => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      expect(status(policy.check(text))).toBe('forward');
      expect(status(policy.check(text))).toBe('SIP/2.0 400 Bad Request');
    });

    it("still forwards the ACK, which shares its INVITE's CSeq", () => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      expect(status(policy.check(sipRequest('ACK', { toTag: 'a' })))).toBe('forward');
    });
  });

  it('forwards responses in the call, such as a 200 to a BYE from Asterisk', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    expect(policy.check(sipResponse('200 OK'))).toEqual(forwarded(sipResponse('200 OK')));
  });

  it('drops a response outside the call', () => {
    const policy = new CallPolicy('ivr');
    expect(policy.check(sipResponse('200 OK'))).toEqual({
      forward: false,
      reason: 'response outside the call',
    });
  });

  it('answers a malformed request with 400 and never throws', () => {
    const policy = new CallPolicy('ivr');
    let verdict: Verdict = forwarded('');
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

  it.each(disguisedInvites)('refuses a second INVITE during the call: %s', (_name, text) => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    expect(status(policy.check(text))).toBe('SIP/2.0 400 Bad Request');
    expect(policy.state).toBe('calling');
  });

  it('drops an ACK of the call that hides an INVITE, without answering it', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    const ack = sipRequest('ACK', { toTag: 'a' });
    const verdict = policy.check(ack + sipRequest('INVITE', { user: '911' }));
    expect(verdict).toEqual({ forward: false, reason: expect.any(String) });
    expect(policy.check(ack)).toEqual(forwarded(ack));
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
      reason: 'not this call',
    });
  });

  it('drops anything that is not SIP, with nothing to answer', () => {
    expect(new CallPolicy('ivr').check('{"hello":1}')).toEqual({
      forward: false,
      reason: 'no end of headers',
    });
  });

  it('forwards the frame as it checked it, with the standard header names', () => {
    const compact = sipRequest('INVITE').replace('Call-ID:', 'i:');
    expect(new CallPolicy('ivr').check(compact)).toEqual(forwarded(sipRequest('INVITE')));
  });

  it('refuses an INVITE without a To tag that is not a retransmission of the first', () => {
    const policy = new CallPolicy('ivr');
    policy.check(sipRequest('INVITE'));
    const again = sipRequest('INVITE').replace('CSeq: 1 INVITE', 'CSeq: 2 INVITE');
    expect(status(policy.check(again))).toBe('SIP/2.0 400 Bad Request');
  });

  describe('once the call ends', () => {
    const afterBye = (): CallPolicy => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      policy.check(sipRequest('BYE', { toTag: 'a' }));
      return policy;
    };

    it('refuses a new INVITE with the same Call-ID after the browser hangs up', () => {
      const policy = afterBye();
      expect(policy.state).toBe('ended');
      expect(status(policy.check(sipRequest('INVITE')))).toBe('SIP/2.0 403 Forbidden');
      expect(status(policy.check(sipRequest('INVITE', { toTag: 'a' })))).toBe(
        'SIP/2.0 403 Forbidden',
      );
    });

    it('refuses a new INVITE after Asterisk hangs up', () => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      policy.observe(sipRequest('BYE', { toTag: 'a' }));
      expect(policy.state).toBe('ended');
      expect(status(policy.check(sipRequest('INVITE')))).toBe('SIP/2.0 403 Forbidden');
      // The browser still answers Asterisk's BYE.
      expect(status(policy.check(sipResponse('200 OK')))).toBe('forward');
    });

    it('ends when Asterisk turns the INVITE down, but still lets the browser ACK', () => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      policy.observe(sipResponse('486 Busy Here').replace('CSeq: 2 BYE', 'CSeq: 1 INVITE'));
      expect(policy.state).toBe('ended');
      expect(status(policy.check(sipRequest('ACK', { toTag: 'a' })))).toBe('forward');
      expect(status(policy.check(sipRequest('INVITE')))).toBe('SIP/2.0 403 Forbidden');
    });

    it.each([
      ['a provisional answer', '180 Ringing', 'CSeq: 1 INVITE'],
      ['a 200 to the INVITE', '200 OK', 'CSeq: 1 INVITE'],
      ['a failure answer to a re-INVITE', '488 Not Acceptable Here', 'CSeq: 5 INVITE'],
      ['another call', '486 Busy Here', 'CSeq: 1 INVITE', 'other'],
    ])('keeps going after %s', (_name, line, cseq, callId = 'call-1') => {
      const policy = new CallPolicy('ivr');
      policy.check(sipRequest('INVITE'));
      policy.observe(sipResponse(line, callId).replace('CSeq: 2 BYE', cseq));
      expect(policy.state).toBe('calling');
    });

    it.each([
      ['a repeated BYE', sipRequest('BYE', { toTag: 'a' })],
      ['a CANCEL', sipRequest('CANCEL')],
    ])('refuses %s', (_name, text) => {
      expect(status(afterBye().check(text))).toBe('SIP/2.0 403 Forbidden');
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
