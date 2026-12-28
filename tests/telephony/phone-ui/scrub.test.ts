/**
 * Tests for the cleaning of SIP messages before the call history keeps them.
 *
 * @packageDocumentation
 */

import {
  hidden,
  learnAddresses,
  participants,
  scrubSipText,
  type AddressNames,
} from '@/apps/sip-phone/core/scrub';

/** An INVITE as a browser sends it, with every kind of value the phone must hide. */
const invite = [
  'INVITE sip:ivr@rcalvert.dev SIP/2.0',
  'Via: SIP/2.0/WSS 7a3k2.invalid;branch=z9hG4bK123;received=203.0.113.7;rport=51234',
  'Max-Forwards: 69',
  'Date: Fri, 25 Dec 2026 12:30:00 GMT',
  'Route: <sip:rcalvert.dev:443;transport=ws?token=eyJhbGciOi.abc-def_g>',
  'Authorization: Digest username="visitor", response="5f2c"',
  '',
  'v=0',
  'o=- 4611 2 IN IP4 127.0.0.1',
  'c=IN IP4 198.51.100.20',
  'a=rtpmap:111 opus/48000/2',
  'a=ice-ufrag:AbCd',
  'a=ice-pwd:secretsecretsecretsecret',
  `a=fingerprint:sha-256 ${Array.from({ length: 32 }, () => 'AB').join(':')}`,
  'a=crypto:1 AES_CM_128_HMAC_SHA1_80 inline:WVNfX19zZW1jdGwgKCkgewkyMjA7fQp9CnVubGVz',
  'a=candidate:1 1 udp 2122260223 2001:db8::1 54400 typ host generation 0 ufrag AbCd',
  'a=candidate:2 1 udp 2122260223 4b1e8d2c-1234-4abc-9def-0123456789ab.local 54401 typ host',
  'a=candidate:3 1 udp 41885439 [2001:db8:0:1::7] 3478 typ relay raddr 0.0.0.0 rport 0',
  'a=ssrc:12345 msid:a1b2 c3d4',
].join('\r\n');

describe('scrubSipText', () => {
  const clean = scrubSipText(invite);

  it.each([
    ['an IPv4 address in a Via parameter', '203.0.113.7'],
    ['an IPv4 address in the SDP', '198.51.100.20'],
    ['the loopback address', '127.0.0.1'],
    ['an IPv6 address', '2001:db8::1'],
    ['a bracketed IPv6 address', '2001:db8:0:1::7'],
    ['the call token', 'eyJhbGciOi'],
    ['the credentials', 'response='],
    ['the ICE password', 'secretsecret'],
    ['the ICE user fragment', 'AbCd'],
    ['the DTLS fingerprint', 'AB:AB'],
    ['the SDES key', 'WVNfX19z'],
    ['the mDNS name', '4b1e8d2c'],
  ])('hides %s', (_kind, value) => {
    expect(clean).not.toContain(value);
  });

  it('says what it hid, where it was', () => {
    expect(clean).toContain(`received=${hidden.ipv4};rport=51234`);
    expect(clean).toContain(`c=IN IP4 ${hidden.ipv4}`);
    expect(clean).toContain(`udp 2122260223 ${hidden.ipv6} 54400`);
    expect(clean).toContain(`?token=${hidden.secret}>`);
    expect(clean).toContain(`Authorization: ${hidden.secret}`);
    expect(clean).toContain(`a=ice-pwd:${hidden.secret}`);
    expect(clean).toContain(`a=fingerprint:${hidden.secret}`);
    expect(clean).toContain(`udp 2122260223 ${hidden.mdns} 54401`);
  });

  it('leaves everything else as it was', () => {
    for (const line of [
      'INVITE sip:ivr@rcalvert.dev SIP/2.0',
      'Max-Forwards: 69',
      'Date: Fri, 25 Dec 2026 12:30:00 GMT',
      'a=rtpmap:111 opus/48000/2',
      'a=ssrc:12345 msid:a1b2 c3d4',
    ]) {
      expect(clean).toContain(line);
    }
  });
});

describe('scrubSipText on the log and the errors of a test call', () => {
  // Put together here, so that no secret scanner takes them for real ones.
  const jwt = ['eyJhbGciOi', 'eyJjYWxsIjoi', 'c2lnbmF0dXJl'].join('.');
  const key = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');

  it.each([
    ['a challenge', 'WWW-Authenticate: Digest nonce="5f2c"', `WWW-Authenticate: ${hidden.secret}`],
    ['a bearer token', 'sent Bearer abc.def-1, got 401', `sent Bearer ${hidden.secret}, got 401`],
    ['a call token alone', `refused ${jwt} at once`, `refused ${hidden.secret} at once`],
    ['a password', 'password=hunter2 user=x', `password=${hidden.secret} user=x`],
    ['a compared password', "password == 'hunter 2'", `password == ${hidden.secret}`],
    ['a secret in JSON', '{"secret": "a b", "n": 1}', `{"secret": ${hidden.secret}, "n": 1}`],
    ['an AWS key', `key ${key}.`, `key ${hidden.secret}.`],
    ['an email address', 'to jo.do+x@example.com now', `to ${hidden.email} now`],
  ])('hides %s', (_kind, text, clean) => {
    expect(scrubSipText(text)).toBe(clean);
  });

  it("keeps SIP addresses, which are no one's inbox", () => {
    const line = 'To: "IVR" <sip:ivr@rcalvert.dev>;tag=1';
    expect(scrubSipText(line)).toBe(line);
  });
});

describe('learnAddresses', () => {
  const sent = [
    'INVITE sip:ivr@x SIP/2.0',
    'Via: SIP/2.0/WSS 7a3k2.invalid;branch=z9hG4bK1',
    '',
    'v=0',
    'c=IN IP4 198.51.100.20',
    'a=candidate:1 1 udp 2122260223 198.51.100.20 54400 typ host',
    'a=candidate:2 1 udp 41885439 192.0.2.50 3478 typ relay raddr 0.0.0.0 rport 0',
  ].join('\r\n');
  const forwarded = 'INVITE sip:ivr@x SIP/2.0\r\nVia: SIP/2.0/WS 10.0.0.3:8088;branch=z9hG4bK2';
  const answer = [
    'SIP/2.0 200 OK',
    'Via: SIP/2.0/WSS 7a3k2.invalid;branch=z9hG4bK1;received=203.0.113.7',
    'Contact: <sip:10.0.0.4:5060>',
    '',
    'v=0',
    'c=IN IP4 10.0.0.4',
  ].join('\r\n');
  const learned = () => {
    const names: AddressNames = new Map();
    learnAddresses({ direction: 'sent', text: sent }, names);
    learnAddresses({ direction: 'forwarded', text: forwarded }, names);
    learnAddresses({ direction: 'received', text: answer }, names);
    return names;
  };

  it('names each address by its owner', () => {
    expect(Object.fromEntries(learned())).toEqual({
      '198.51.100.20': participants.client,
      '192.0.2.50': participants.relay,
      '10.0.0.3': participants.bridge,
      '203.0.113.7': participants.client,
      '10.0.0.4': participants.asterisk,
    });
  });

  it('shows the owner in the log where it would have hidden the address', () => {
    const names = learned();
    expect(scrubSipText(answer, names)).toContain('received=[client]');
    expect(scrubSipText(answer, names)).toContain('c=IN IP4 [asterisk]');
    expect(scrubSipText(forwarded, names)).toContain('WS [bridge]:8088');
    expect(scrubSipText('c=IN IP4 192.0.2.99', names)).toContain(hidden.ipv4);
  });

  it('names the far end a server when the browser called it directly', () => {
    const names: AddressNames = new Map();
    learnAddresses({ direction: 'received', text: answer }, names, 'server');
    expect(names.get('10.0.0.4')).toBe(participants.server);
  });
});
