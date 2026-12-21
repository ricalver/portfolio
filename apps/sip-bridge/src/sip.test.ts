import { describe, expect, it } from 'vitest';
import { isKeepalive, maxHeaders, parseFrame, replyTo, uriUser } from './sip.ts';
import type { Parsed, Transaction } from './sip.ts';
import { sipRequest, sipResponse } from './test-messages.ts';

/** The reason a frame was refused, or `ok`. */
function verdict(parsed: Parsed): string {
  return parsed.ok ? 'ok' : `${parsed.status} ${parsed.reason}`;
}

/** Replaces one header line of a message. */
function withHeader(message: string, name: string, line: string | null): string {
  const lines = message.split('\r\n');
  const at = lines.findIndex((each) => each.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  if (line === null) lines.splice(at, 1);
  else lines.splice(at, 1, line);
  return lines.join('\r\n');
}

describe('parseFrame', () => {
  it('reads a call to the IVR', () => {
    expect(parseFrame(sipRequest('INVITE', { callId: 'abc@host' }))).toMatchObject({
      ok: true,
      frame: {
        kind: 'request',
        method: 'INVITE',
        user: 'ivr',
        callId: 'abc@host',
        toTag: null,
        cseq: { seq: 1, method: 'INVITE' },
      },
    });
  });

  it('reads the To tag of a request inside the call', () => {
    const parsed = parseFrame(sipRequest('BYE', { toTag: 'ast-1' }));
    expect(parsed.ok && parsed.frame.kind === 'request' && parsed.frame.toTag).toBe('ast-1');
  });

  it('reads a response', () => {
    expect(parseFrame(sipResponse('200 OK', 'c-9'))).toMatchObject({
      ok: true,
      frame: { kind: 'response', status: 200, callId: 'c-9', cseq: { seq: 2, method: 'BYE' } },
    });
  });

  it('reads compact header names', () => {
    const compact = sipRequest('INVITE', { callId: 'short' })
      .replace('Call-ID:', 'i:')
      .replace('Content-Length:', 'l:');
    expect(verdict(parseFrame(compact))).toBe('ok');
  });

  it('reads a body whose length is counted in bytes, not characters', () => {
    expect(verdict(parseFrame(sipRequest('INVITE', { body: 's=café\r\n' })))).toBe('ok');
  });

  describe('refuses a frame with more than one message in it', () => {
    it('when a second request follows the first', () => {
      const two = sipRequest('INVITE') + sipRequest('OPTIONS', { callId: 'smuggled' });
      expect(verdict(parseFrame(two))).toBe('400 content length does not match the body');
    });

    it('when the second message hides behind a body', () => {
      const body = 'v=0\r\n';
      const hidden = sipRequest('INVITE', { body }) + sipRequest('REGISTER');
      expect(verdict(parseFrame(hidden))).toBe('400 content length does not match the body');
    });

    it('when Content-Length says less than the body', () => {
      const short = withHeader(
        sipRequest('INVITE', { body: 'v=0\r\n' }),
        'Content-Length',
        'Content-Length: 2',
      );
      expect(verdict(parseFrame(short))).toBe('400 content length does not match the body');
    });

    it('when a response carries a request after it', () => {
      const two = sipResponse('200 OK') + sipRequest('MESSAGE');
      expect(verdict(parseFrame(two))).toBe('400 content length does not match the body');
    });
  });

  describe('sanitizes before reading', () => {
    it.each([
      ['a NUL byte', sipRequest('INVITE').replace('Max-Forwards: 69', 'Max-Forwards: 69\u0000')],
      ['an escape character', sipRequest('INVITE').replace('call-1', 'call-\u001b[31m')],
      ['a DEL character', sipRequest('INVITE').replace('call-1', 'call\u007f')],
    ])('refuses %s', (_name, text) => {
      expect(verdict(parseFrame(text))).toBe('400 control character');
    });

    it.each([
      ['a bare LF', sipRequest('INVITE').replace('\r\nCall-ID', '\nCall-ID')],
      ['a bare CR', sipRequest('INVITE').replace('\r\nCall-ID', '\rCall-ID')],
    ])('refuses %s', (_name, text) => {
      expect(verdict(parseFrame(text))).toBe('400 bare line break');
    });

    it('refuses a message with no blank line after the headers', () => {
      expect(verdict(parseFrame('INVITE sip:ivr@x SIP/2.0\r\nCall-ID: a'))).toBe(
        '400 no end of headers',
      );
    });

    it('refuses a folded header', () => {
      const folded = sipRequest('INVITE').replace('\r\nCall-ID: call-1', '\r\nSubject: a\r\n b');
      expect(verdict(parseFrame(folded))).toBe('400 folded header');
    });

    it('refuses too many headers', () => {
      const many = sipRequest('INVITE').replace(
        'Max-Forwards: 69',
        ['Max-Forwards: 69', ...Array.from({ length: maxHeaders }, (_, n) => `X-${n}: y`)].join(
          '\r\n',
        ),
      );
      expect(verdict(parseFrame(many))).toBe('400 too many headers');
    });

    it('refuses an oversized header line', () => {
      const long = sipRequest('INVITE').replace(
        'Max-Forwards: 69',
        `Max-Forwards: 69\r\nX: ${'a'.repeat(3000)}`,
      );
      expect(verdict(parseFrame(long))).toBe('400 header too long');
    });

    it('refuses a header line with no name', () => {
      const nameless = sipRequest('INVITE').replace('Max-Forwards: 69', ': 69');
      expect(verdict(parseFrame(nameless))).toBe('400 malformed header');
    });
  });

  describe('checks the schema of the headers', () => {
    it.each(['Call-ID', 'CSeq', 'From', 'To', 'Content-Length'])('needs %s once', (name) => {
      const message = sipRequest('INVITE');
      const missing = withHeader(message, name, null);
      expect(verdict(parseFrame(missing))).toBe(`400 ${name.toLowerCase()} must appear once`);
      const line = message.split('\r\n').find((each) => each.startsWith(`${name}:`)) ?? '';
      const twice = withHeader(message, name, `${line}\r\n${line}`);
      expect(verdict(parseFrame(twice))).toBe(`400 ${name.toLowerCase()} must appear once`);
    });

    it('needs a Via', () => {
      expect(verdict(parseFrame(withHeader(sipRequest('INVITE'), 'Via', null)))).toBe('400 no via');
    });

    it.each([
      ['a Call-ID with a space', 'Call-ID: two words', '400 call-id'],
      ['a Call-ID with two @', 'Call-ID: a@b@c', '400 call-id'],
      ['a CSeq with no method', 'CSeq: 1', '400 cseq'],
      ['a CSeq that is too large', 'CSeq: 4294967296 INVITE', '400 cseq'],
      ['a CSeq for another method', 'CSeq: 1 BYE', '400 cseq method'],
      ['a Max-Forwards over 255', 'Max-Forwards: 999', '400 max-forwards'],
      ['a Max-Forwards that is not a number', 'Max-Forwards: many', '400 max-forwards'],
      ['a To tag with a quote', 'To: <sip:ivr@bridge.invalid>;tag=a"b', '400 to tag'],
      ['an empty To tag', 'To: <sip:ivr@bridge.invalid>;tag=', '400 to tag'],
    ])('refuses %s', (_name, line, reason) => {
      const name = line.slice(0, line.indexOf(':'));
      expect(verdict(parseFrame(withHeader(sipRequest('INVITE'), name, line)))).toBe(reason);
    });

    it.each(['%E0%A4%A', '%zz', '%', 'i%0Dvr', 'iv%20r', 'a'.repeat(65)])(
      'refuses the Request-URI user %j',
      (user) => {
        expect(verdict(parseFrame(sipRequest('INVITE', { user })))).toBe('400 request-uri user');
      },
    );

    it('decodes a safe %-escape in the user', () => {
      const parsed = parseFrame(sipRequest('INVITE', { user: '%69vr' }));
      expect(parsed.ok && parsed.frame.kind === 'request' && parsed.frame.user).toBe('ivr');
    });

    it.each([
      'GET / HTTP/1.1',
      'INVITE sip:ivr@x SIP/3.0',
      'invite sip:ivr@x SIP/2.0',
      'SIP/2.0 99 Low',
    ])('refuses the start line %j', (line) => {
      const text = sipRequest('INVITE').replace(/^[^\r]*/, line);
      expect(verdict(parseFrame(text))).toBe('400 start line');
    });
  });

  it.each(['REGISTER', 'MESSAGE', 'SUBSCRIBE', 'OPTIONS', 'INFO', 'REFER', 'PUBLISH', 'UPDATE'])(
    'refuses %s with 405, after the headers check out',
    (method) => {
      const parsed = parseFrame(sipRequest(method));
      expect(verdict(parsed)).toBe(`405 method ${method}`);
      expect(parsed.ok ? null : parsed.transaction?.callId).toBe('call-1');
    },
  );

  it('never throws, whatever it is given', () => {
    const samples = ['', '\r\n\r\n', 'SIP/2.0', 'INVITE', '%', sipRequest('INVITE').slice(0, 40)];
    for (let index = 0; index < 500; index += 1) {
      const base = sipRequest('INVITE', { body: 'v=0\r\n' });
      const cut = (index * 7919) % base.length;
      samples.push(base.slice(0, cut) + String.fromCharCode(index % 256) + base.slice(cut + 1));
    }
    for (const sample of samples) expect(() => parseFrame(sample)).not.toThrow();
  });
});

describe('uriUser', () => {
  it.each([
    ['sip:ivr@bridge.invalid', 'ivr'],
    ['sips:ivr@bridge.invalid;transport=ws', 'ivr'],
    ['sip:%69vr@x', 'ivr'],
    ['sip:bridge.invalid', null],
    ['sip:%E0%A4%A@x', undefined],
    ['tel:+15555550100', undefined],
  ])('reads %s as %s', (uri, user) => {
    expect(uriUser(uri)).toBe(user);
  });
});

describe('replyTo', () => {
  const transaction: Transaction = {
    via: ['SIP/2.0/WSS abc.invalid;branch=z9hG4bK1', 'SIP/2.0/WSS def.invalid;branch=z9hG4bK2'],
    from: '<sip:browser@bridge.invalid>;tag=caller',
    to: '<sip:ivr@bridge.invalid>',
    callId: 'c9',
    cseq: '1 INVITE',
    method: 'INVITE',
  };

  it('copies the transaction headers and tags the To', () => {
    expect(replyTo(transaction, 403, 'Forbidden')).toBe(
      [
        'SIP/2.0 403 Forbidden',
        'Via: SIP/2.0/WSS abc.invalid;branch=z9hG4bK1',
        'Via: SIP/2.0/WSS def.invalid;branch=z9hG4bK2',
        'From: <sip:browser@bridge.invalid>;tag=caller',
        'To: <sip:ivr@bridge.invalid>;tag=bridge',
        'Call-ID: c9',
        'CSeq: 1 INVITE',
        'Server: portfolio-sip-bridge',
        'Content-Length: 0',
        '',
        '',
      ].join('\r\n'),
    );
  });

  it('keeps an existing To tag', () => {
    const reply = replyTo({ ...transaction, to: '<sip:ivr@x>;tag=ast' }, 481, 'Gone');
    expect(reply).toContain('To: <sip:ivr@x>;tag=ast\r\n');
  });

  it('never answers an ACK', () => {
    expect(replyTo({ ...transaction, method: 'ACK' }, 400, 'Bad Request')).toBeNull();
  });
});

describe('isKeepalive', () => {
  it.each([
    ['\r\n\r\n', true],
    ['\r\n', true],
    ['', false],
    ['\r\n\r\n\r\n', false],
    ['\r\n\r\nINVITE', false],
  ])('reads %j as %s', (text, expected) => {
    expect(isKeepalive(text)).toBe(expected);
  });
});
