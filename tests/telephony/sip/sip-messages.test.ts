import { describe, expect, it } from 'vitest';
import {
  headerTag,
  isKeepalive,
  maxHeaders,
  parseFrame,
  readAsterisk,
  replyTo,
  serializeFrame,
  uriUser,
} from '@portfolio/sip-bridge/sip';
import type { Parsed, Transaction } from '@portfolio/sip-bridge/sip';
import { asteriskRequest, sipRequest, sipResponse } from './sip-messages.ts';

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
        cseq: { seq: 1, method: 'INVITE' },
      },
    });
  });

  it('leaves out the To tag of a request that starts a call', () => {
    const parsed = parseFrame(sipRequest('INVITE'));
    expect(parsed).toMatchObject({ ok: true });
    expect(parsed).not.toHaveProperty('frame.toTag');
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
      ['a To tag with a quote', 'To: <sip:ivr@bridge.invalid>;tag=a"b', '400 to'],
      ['an empty To tag', 'To: <sip:ivr@bridge.invalid>;tag=', '400 to'],
      ['a quoted To tag', 'To: <sip:ivr@bridge.invalid>;tag="a"', '400 to tag'],
      ['two To tags', 'To: <sip:ivr@bridge.invalid>;tag=a;tag=b', '400 to tag'],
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

  describe('allows only the headers it knows, each to its own schema', () => {
    it.each([
      'Subject: hi',
      'Route: <sip:elsewhere.invalid;lr>',
      'X-Other: 1',
      'P-Asserted-Identity: <sip:a@b>',
    ])('refuses the unknown header %j, and can still answer', (line) => {
      const message = sipRequest('INVITE').replace(
        'Max-Forwards: 69',
        `Max-Forwards: 69\r\n${line}`,
      );
      const parsed = parseFrame(message);
      expect(verdict(parsed)).toBe(`400 header ${line.slice(0, line.indexOf(':')).toLowerCase()}`);
      expect(parsed.ok ? undefined : parsed.transaction?.callId).toBe('call-1');
    });

    it.each([
      ['a Via with a bad transport', 'Via: SIP/2.0/XYZ abc.invalid;branch=z9hG4bK1', '400 via'],
      ['a Via with a space in the host', 'Via: SIP/2.0/WSS a b;branch=z9hG4bK1', '400 via'],
      ['a From with no angle brackets', 'From: sip:browser@bridge.invalid;tag=caller', '400 from'],
      ['a From with two URIs', 'From: <sip:a@x><sip:b@y>;tag=caller', '400 from'],
      ['a To that is not SIP', 'To: <tel:+15555550100>', '400 to'],
      ['a Contact with a quote in the URI', 'Contact: <sip:a"@x>', '400 contact'],
      ['a Content-Type of HTML', 'Content-Type: text/html', '400 content-type'],
      ['a lowercase Allow', 'Allow: invite, ack', '400 allow'],
      ['a Supported with a space in a tag', 'Supported: ice, re places', '400 supported'],
      [
        'a Session-Expires with a bad refresher',
        'Session-Expires: 90;refresher=me',
        '400 session-expires',
      ],
      ['a User-Agent with non-ASCII text', 'User-Agent: café', '400 user-agent'],
      ['an empty User-Agent', 'User-Agent:', '400 user-agent'],
      ['an X-Test-Id with a slash', 'X-Test-Id: a/b', '400 x-test-id'],
    ])('refuses %s', (_name, line, reason) => {
      const message = sipRequest('INVITE');
      const name = line.slice(0, line.indexOf(':'));
      const text = message.includes(`\r\n${name}:`)
        ? withHeader(message, name, line)
        : message.replace('Max-Forwards: 69', `Max-Forwards: 69\r\n${line}`);
      expect(verdict(parseFrame(text))).toBe(reason);
    });

    it.each([
      ['two Contacts', 'Contact: <sip:a@x>\r\nContact: <sip:b@x>', '400 contact count'],
      [
        'six Vias',
        Array.from({ length: 6 }, (_, n) => `Via: SIP/2.0/WSS h${n}.invalid`).join('\r\n'),
        '400 via count',
      ],
    ])('refuses %s', (_name, lines, reason) => {
      const message = sipRequest('INVITE').replace(
        'Max-Forwards: 69',
        `Max-Forwards: 69\r\n${lines}`,
      );
      expect(verdict(parseFrame(message))).toBe(reason);
    });

    it('refuses a response with a Max-Forwards, which only requests carry', () => {
      const response = sipResponse('200 OK').replace('CSeq:', 'Max-Forwards: 70\r\nCSeq:');
      expect(verdict(parseFrame(response))).toBe('400 max-forwards count');
    });

    it('accepts every header JsSIP sends with an INVITE', () => {
      const lines = [
        'Contact: <sip:k3j2@abc.invalid;transport=ws;ob>;+sip.ice;+sip.instance="<urn:uuid:1-2>"',
        'Allow: INVITE,ACK,CANCEL,BYE,UPDATE,MESSAGE,OPTIONS,REFER,INFO,NOTIFY',
        'Supported: ice,replaces,outbound,timer',
        'Session-Expires: 90',
        'User-Agent: JsSIP 3.15.0',
        'Accept: application/sdp, application/dtmf-relay',
      ];
      const message = sipRequest('INVITE', { body: 'v=0\r\n' }).replace(
        'From: <sip:browser@bridge.invalid>;tag=caller',
        `From: "Visitor" <sip:browser@bridge.invalid>;tag=caller\r\n${lines.join('\r\n')}`,
      );
      expect(verdict(parseFrame(message))).toBe('ok');
    });
  });

  describe('checks the body', () => {
    it('refuses a body with no Content-Type', () => {
      const text = withHeader(sipRequest('INVITE', { body: 'v=0\r\n' }), 'Content-Type', null);
      expect(verdict(parseFrame(text))).toBe('400 body without content-type');
    });

    it.each([
      ['plain text', 'hello\r\n'],
      ['an SDP line with no type', '=0\r\n'],
      ['an uppercase type', 'V=0\r\n'],
      ['a missing final CRLF', 'v=0'],
      ['a blank line', 'v=0\r\n\r\n'],
    ])('refuses a body of %s', (_name, body) => {
      expect(verdict(parseFrame(sipRequest('INVITE', { body })))).toBe('400 body is not SDP');
    });
  });

  it.each(['REGISTER', 'MESSAGE', 'SUBSCRIBE', 'OPTIONS', 'INFO', 'REFER', 'PUBLISH', 'UPDATE'])(
    'refuses %s with 405, after the headers check out',
    (method) => {
      const parsed = parseFrame(sipRequest(method));
      expect(verdict(parsed)).toBe(`405 method ${method}`);
      expect(parsed.ok ? undefined : parsed.transaction?.callId).toBe('call-1');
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

describe('serializeFrame', () => {
  it('writes a checked frame back out exactly when it was sent the standard way', () => {
    const message = sipRequest('INVITE', { body: 'v=0\r\ns=-\r\n' });
    const parsed = parseFrame(message);
    expect(parsed.ok && serializeFrame(parsed.frame)).toBe(message);
    const response = sipResponse('200 OK');
    const read = parseFrame(response);
    expect(read.ok && serializeFrame(read.frame)).toBe(response);
  });

  it('spells every header name the standard way', () => {
    const odd = sipRequest('INVITE')
      .replace('Call-ID:', 'i:')
      .replace('Max-Forwards: 69', 'MAX-FORWARDS:69');
    const parsed = parseFrame(odd);
    expect(parsed.ok && serializeFrame(parsed.frame)).toBe(sipRequest('INVITE'));
  });
});

describe('uriUser', () => {
  it.each([
    ['sip:ivr@bridge.invalid', { kind: 'user', user: 'ivr' }],
    ['sips:ivr@bridge.invalid;transport=ws', { kind: 'user', user: 'ivr' }],
    ['sip:%69vr@x', { kind: 'user', user: 'ivr' }],
    ['sip:bridge.invalid', { kind: 'none' }],
    ['sip:%E0%A4%A@x', { kind: 'malformed' }],
    ['tel:+15555550100', { kind: 'malformed' }],
  ])('reads %s', (uri, user) => {
    expect(uriUser(uri)).toEqual(user);
  });
});

describe('headerTag', () => {
  it.each([
    ['<sip:ivr@x>;tag=a1', { kind: 'tag', tag: 'a1' }],
    ['"IVR" <sip:ivr@x> ; TAG=a1', { kind: 'tag', tag: 'a1' }],
    ['<sip:ivr@x>', { kind: 'none' }],
    ['<sip:ivr@x;tag=evil>', { kind: 'none' }],
    ['<sip:ivr@x;tag=evil>;tag=real', { kind: 'tag', tag: 'real' }],
    ['<sip:ivr@x>;x="a;tag=evil"', { kind: 'none' }],
    ['<sip:ivr@x>;tag=a;tag=b', { kind: 'malformed' }],
    ['<sip:ivr@x>;tag="a"', { kind: 'malformed' }],
    ['sip:ivr@x;tag=a', { kind: 'malformed' }],
  ])('reads %s', (value, tag) => {
    expect(headerTag(value)).toEqual(tag);
  });

  it('keeps a tag inside the URI out of the parsed frame', () => {
    const text = withHeader(sipRequest('BYE'), 'To', 'To: <sip:ivr@bridge.invalid;tag=evil>');
    const parsed = parseFrame(text);
    expect(parsed).toMatchObject({ ok: true });
    expect(parsed).not.toHaveProperty('frame.toTag');
  });
});

describe('readAsterisk', () => {
  it('reads a BYE from Asterisk, with what an answer to it needs', () => {
    expect(readAsterisk(sipRequest('BYE', { callId: 'c1', toTag: 'a' }))).toEqual({
      kind: 'request',
      method: 'BYE',
      callId: 'c1',
      seq: 1,
      inDialog: true,
      transaction: {
        via: ['SIP/2.0/WSS abc.invalid;branch=z9hG4bK1'],
        from: '<sip:browser@bridge.invalid>;tag=caller',
        to: '<sip:ivr@bridge.invalid>;tag=a',
        callId: 'c1',
        cseq: '1 BYE',
        method: 'BYE',
      },
    });
  });

  it("reads a callback INVITE's id, outside any dialog (ADR 0044)", () => {
    const callback = asteriskRequest('INVITE', { callbackId: 'id-1' });
    expect(readAsterisk(callback)).toMatchObject({
      kind: 'request',
      method: 'INVITE',
      inDialog: false,
      callbackId: 'id-1',
    });
    expect(readAsterisk(asteriskRequest('INVITE'))).not.toHaveProperty('callbackId');
  });

  it('reads a response, with compact names', () => {
    expect(readAsterisk(sipResponse('486 Busy Here', 'c2').replace('Call-ID:', 'i:'))).toEqual({
      kind: 'response',
      status: 486,
      callId: 'c2',
      cseq: { seq: 2, method: 'BYE' },
    });
  });

  it.each(['\r\n\r\n', '', 'nonsense'])('reads %j as other', (text) => {
    expect(readAsterisk(text)).toEqual({ kind: 'other' });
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

  it('adds a tag when the only tag is inside the To URI', () => {
    const reply = replyTo({ ...transaction, to: '<sip:ivr@x;tag=evil>' }, 400, 'Bad Request');
    expect(reply).toContain('To: <sip:ivr@x;tag=evil>;tag=bridge\r\n');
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
