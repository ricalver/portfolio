import { describe, expect, it } from 'vitest';
import { CallPolicy } from '@portfolio/sip-bridge/policy';
import type { Verdict } from '@portfolio/sip-bridge/policy';
import {
  answerToAsterisk,
  asteriskRequest,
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

  describe('the call return app (ADR 0044)', () => {
    const rules = {
      extension: 'callback',
      minDelaySeconds: 5,
      maxDelaySeconds: 60,
      defaultDelaySeconds: 15,
    };
    const appCall = (delay?: string): string => {
      const invite = sipRequest('INVITE', { user: 'callback' });
      return delay === undefined
        ? invite
        : invite.replace('Content-Length:', `X-Callback-Delay: ${delay}\r\nContent-Length:`);
    };
    /** The callback id the bridge sent Asterisk with the app's call. */
    const idIn = (verdict: Verdict): string =>
      (verdict.forward && /X-Callback-Id: (\S+)/.exec(verdict.text)?.[1]) || 'none';
    /** A policy whose call to the app has ended, so it waits for the callback, and the callback. */
    const waiting = (): CallPolicy & { readonly callback: (callId?: string) => string } => {
      const policy = new CallPolicy('ivr', rules);
      const callbackId = idIn(policy.check(appCall('20')));
      policy.observe(sipRequest('BYE', { toTag: 'a' }));
      return Object.assign(policy, {
        callback: (callId = 'callback-1') => asteriskRequest('INVITE', { callId, callbackId }),
      });
    };
    const sentDelay = (verdict: Verdict): string | undefined =>
      verdict.forward ? /X-Callback-Delay: (\d+)/.exec(verdict.text)?.[1] : 'refused';
    /** The bridge's answer to Asterisk, `forward`, or `silent` when it drops the frame. */
    const toAsterisk = (verdict: ReturnType<CallPolicy['observe']>): string =>
      verdict.forward ? 'forward' : (verdict.reply?.split('\r\n')[0] ?? 'silent');

    it.each([
      ['the delay asked for', '20', '20'],
      ['the shortest delay for one too short', '1', '5'],
      ['the longest delay for one too long', '999', '60'],
      ['the default delay when none is asked for', undefined, '15'],
    ])('sends Asterisk %s', (_name, asked, sent) => {
      expect(sentDelay(new CallPolicy('ivr', rules).check(appCall(asked)))).toBe(sent);
    });

    it('drops the delay from a call to the IVR', () => {
      const invite = appCall('20').replaceAll('sip:callback@', 'sip:ivr@');
      expect(sentDelay(new CallPolicy('ivr', rules).check(invite))).toBeUndefined();
    });

    it('waits for the callback only once the call to the app ends', () => {
      const policy = new CallPolicy('ivr', rules);
      policy.check(appCall('20'));
      expect(policy.awaitingCallback).toBeUndefined();
      // Asterisk can't ring the browser during the call.
      expect(toAsterisk(policy.observe(asteriskRequest('INVITE')))).toBe('SIP/2.0 486 Busy Here');
      policy.observe(sipRequest('BYE', { toTag: 'a' }));
      expect(policy.awaitingCallback).toBe(20);
    });

    const failure = (line: string): string =>
      sipResponse(line).replace('CSeq: 2 BYE', 'CSeq: 1 INVITE');
    it.each<[string, (policy: CallPolicy) => void]>([
      ['the visitor hangs up first', (policy) => policy.check(sipRequest('BYE', { toTag: 'a' }))],
      [
        'the visitor cancels it',
        (policy) => {
          policy.check(sipRequest('CANCEL'));
          policy.observe(failure('487 Request Terminated'));
        },
      ],
      ['Asterisk refuses it', (policy) => policy.observe(failure('486 Busy Here'))],
    ])('waits for no callback when %s', (_name, end) => {
      const policy = new CallPolicy('ivr', rules);
      const callbackId = idIn(policy.check(appCall('20')));
      end(policy);
      expect(policy.awaitingCallback).toBeUndefined();
      const invite = asteriskRequest('INVITE', { callId: 'callback-1', callbackId });
      expect(toAsterisk(policy.observe(invite))).not.toBe('forward');
    });

    it("waits for the callback when Asterisk's BYE crosses the visitor's", () => {
      const policy = new CallPolicy('ivr', rules);
      policy.check(appCall('20'));
      policy.check(sipRequest('BYE', { toTag: 'a' }));
      policy.observe(sipRequest('BYE', { toTag: 'a' }));
      expect(policy.awaitingCallback).toBe(20);
    });

    it('passes the one callback and the requests and answers of its call', () => {
      const policy = waiting();
      expect(toAsterisk(policy.observe(policy.callback()))).toBe('forward');
      expect(policy.state).toBe('calling');
      expect(policy.awaitingCallback).toBeUndefined();
      expect(status(policy.check(answerToAsterisk('180 Ringing')))).toBe('forward');
      expect(status(policy.check(answerToAsterisk('200 OK')))).toBe('forward');
      expect(toAsterisk(policy.observe(asteriskRequest('ACK', { toTag: 'visitor' })))).toBe(
        'forward',
      );
      expect(status(policy.check(sipRequest('BYE', { callId: 'callback-1', toTag: 'ast' })))).toBe(
        'forward',
      );
      expect(policy.state).toBe('ended');
    });

    it('never passes on a redirect, so a visitor cannot make Asterisk call elsewhere', () => {
      const policy = waiting();
      policy.observe(policy.callback());
      expect(status(policy.check(answerToAsterisk('302 Moved Temporarily')))).toBe('silent');
      expect(status(policy.check(answerToAsterisk('200 OK')))).toBe('forward');
    });

    it('ends the callback when the browser declines it', () => {
      const policy = waiting();
      policy.observe(policy.callback());
      expect(status(policy.check(answerToAsterisk('486 Busy Here')))).toBe('forward');
      expect(policy.state).toBe('ended');
      expect(policy.awaitingCallback).toBeUndefined();
    });

    it('refuses a second callback, during the first one or after it', () => {
      const policy = waiting();
      policy.observe(policy.callback());
      const second = policy.callback('callback-2');
      expect(toAsterisk(policy.observe(second))).toBe('SIP/2.0 486 Busy Here');
      policy.check(answerToAsterisk('603 Decline'));
      expect(toAsterisk(policy.observe(second))).toBe('SIP/2.0 403 Forbidden');
    });

    it('gives each call to the app its own callback id', () => {
      const ids = [1, 2].map(() => idIn(new CallPolicy('ivr', rules).check(appCall())));
      expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
      expect(ids[1]).not.toBe(ids[0]);
    });

    it.each([
      ['no callback id', undefined],
      ["another connection's callback id", '00000000-0000-4000-8000-000000000000'],
    ])('refuses a callback with %s, and keeps waiting', (_name, callbackId) => {
      const policy = waiting();
      const invite = asteriskRequest('INVITE', callbackId === undefined ? {} : { callbackId });
      expect(toAsterisk(policy.observe(invite))).toBe('SIP/2.0 403 Forbidden');
      expect(policy.awaitingCallback).toBe(20);
      expect(toAsterisk(policy.observe(policy.callback('callback-2')))).toBe('forward');
    });

    it('takes no callback id from the browser', () => {
      const forged = appCall().replace(
        'Content-Length:',
        'X-Callback-Id: forged\r\nContent-Length:',
      );
      expect(status(new CallPolicy('ivr', rules).check(forged))).toBe('SIP/2.0 400 Bad Request');
    });

    it('refuses a callback to a connection that called the IVR', () => {
      const policy = new CallPolicy('ivr', rules);
      policy.check(sipRequest('INVITE'));
      policy.observe(sipRequest('BYE', { toTag: 'a' }));
      expect(policy.awaitingCallback).toBeUndefined();
      expect(toAsterisk(policy.observe(asteriskRequest('INVITE')))).toBe('SIP/2.0 403 Forbidden');
    });

    it('refuses a callback before any call', () => {
      const policy = new CallPolicy('ivr', rules);
      expect(toAsterisk(policy.observe(asteriskRequest('INVITE')))).toBe('SIP/2.0 486 Busy Here');
      expect(policy.calling).toBe(false);
    });

    it.each([
      ['a request of another kind', asteriskRequest('MESSAGE')],
      ['an INVITE that claims a dialog', asteriskRequest('INVITE', { toTag: 'visitor' })],
      ['a BYE for another call', asteriskRequest('BYE', { toTag: 'visitor' })],
    ])('refuses %s from Asterisk outside the calls, even while waiting', (_name, text) => {
      const policy = waiting();
      expect(toAsterisk(policy.observe(text))).toBe('SIP/2.0 481 Call/Transaction Does Not Exist');
      expect(policy.awaitingCallback).toBe(20);
    });

    it('drops an ACK from Asterisk outside the calls without answering it', () => {
      expect(toAsterisk(waiting().observe(asteriskRequest('ACK', { toTag: 'v' })))).toBe('silent');
    });

    it("refuses the browser's answers for a callback that never came", () => {
      expect(status(waiting().check(answerToAsterisk('200 OK')))).toBe('silent');
    });
  });
});
