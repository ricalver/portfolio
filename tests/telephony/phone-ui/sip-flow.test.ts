/**
 * Tests for turning a call's SIP log into the steps of its ladder diagram.
 *
 * @packageDocumentation
 */

import type { LoggedMessage } from '@/apps/sip-phone/core/call-history';
import {
  flowLanes,
  flowSteps,
  headerValue,
  splitSipMessage,
  statusClass,
} from '@/apps/sip-phone/core/sip-flow';

const invite = [
  'INVITE sip:ivr@localhost SIP/2.0',
  'v: SIP/2.0/WSS h7k2.invalid;branch=z9hG4bK8',
  'Call-ID: 9f3k2',
  'CSeq: 1 INVITE',
  'Contact: <sip:visitor@h7k2.invalid;transport=ws>',
  ' ;expires=60',
  'Content-Type: application/sdp',
  '',
  'v=0',
  'c=IN IP4 [IPv4]',
].join('\r\n');

const message = (direction: LoggedMessage['direction'], text: string, at = 0) => ({
  direction,
  text,
  at,
});

describe('splitSipMessage', () => {
  it('splits the start line, the headers and the body, long names for compact ones', () => {
    const parts = splitSipMessage(invite);
    expect(parts.startLine).toBe('INVITE sip:ivr@localhost SIP/2.0');
    expect(parts.headers.map((header) => header.name)).toEqual([
      'Via',
      'Call-ID',
      'CSeq',
      'Contact',
      'Content-Type',
    ]);
    expect(parts.body).toBe('v=0\nc=IN IP4 [IPv4]');
  });

  it('joins a folded header line onto the header above it', () => {
    expect(headerValue(splitSipMessage(invite), 'contact')).toBe(
      '<sip:visitor@h7k2.invalid;transport=ws> ;expires=60',
    );
  });

  it('has no body without a blank line, and skips lines that are not headers', () => {
    const parts = splitSipMessage('SIP/2.0 100 Trying\nnot a header\nCSeq: 1 INVITE');
    expect(parts.body).toBe('');
    expect(parts.headers).toEqual([{ name: 'CSeq', value: '1 INVITE' }]);
  });
});

describe('flowSteps', () => {
  const log = [
    message('sent', invite, 210),
    message('received', 'SIP/2.0 100 Trying\nCall-ID: 9f3k2\nCSeq: 1 INVITE', 260),
    message('received', 'SIP/2.0 200 OK\nCall-ID: 9f3k2\nCSeq: 1  invite', 1420),
    message('sent', 'ACK sip:ivr@localhost SIP/2.0\nCall-ID: 9f3k2\nCSeq: 1 ACK', 1430),
    message('received', 'SIP/2.0 486\nCall-ID: other\nCSeq: 1 INVITE', 1500),
  ];

  it('labels requests by method and responses by code and reason', () => {
    expect(flowSteps(log).map((step) => step.label)).toEqual([
      'INVITE',
      '100 Trying',
      '200 OK',
      'ACK',
      '486',
    ]);
    expect(flowSteps(log).map((step) => step.status)).toEqual([
      undefined,
      100,
      200,
      undefined,
      486,
    ]);
  });

  it('ties a request to its responses, but not to the ACK or another call', () => {
    const [request, trying, ok, ack, busy] = flowSteps(log).map((step) => step.transaction);
    expect(trying).toBe(request);
    expect(ok).toBe(request);
    expect(ack).not.toBe(request);
    expect(busy).not.toBe(request);
  });

  it('leaves out the tie when the message lacks its headers', () => {
    expect(flowSteps([message('sent', 'OPTIONS sip:ivr@localhost SIP/2.0')])[0]).not.toHaveProperty(
      'transaction',
    );
  });
});

describe('flowSteps with the bridge’s copy', () => {
  const invite = 'INVITE sip:ivr@localhost SIP/2.0\nCall-ID: a1\nCSeq: 1 INVITE';
  const log = [
    message('sent', invite, 10),
    message('forwarded', invite, 12),
    message('received', 'SIP/2.0 200 OK\nCall-ID: a1\nCSeq: 1 INVITE', 900),
    message('sent', 'INVITE sip:911@localhost SIP/2.0\nCall-ID: b2\nCSeq: 1 INVITE', 1000),
    { direction: 'refused' as const, text: '', at: 1001, status: 403 },
    message('received', 'SIP/2.0 403 Forbidden\nCall-ID: b2\nCSeq: 1 INVITE', 1002),
    message('sent', 'ACK sip:911@localhost SIP/2.0\nCall-ID: b2\nCSeq: 1 ACK', 1003),
    { direction: 'refused' as const, text: '', at: 1004 },
  ];

  it('adds a lane for the server behind the bridge', () => {
    expect(flowLanes({ kind: 'bridge' }, log)).toEqual(['browser', 'bridge', 'server']);
    expect(flowLanes({ kind: 'bridge' }, log.slice(0, 1))).toEqual(['browser', 'bridge']);
    expect(flowLanes({ kind: 'direct' }, log)).toEqual(['browser', 'server']);
  });

  it('stops the browser’s messages at the bridge, and shows what went on and came back', () => {
    expect(
      flowSteps(log).map(({ from, to, kind, label, status }) => [from, to, kind, label, status]),
    ).toEqual([
      ['browser', 'bridge', 'request', 'INVITE', undefined],
      ['bridge', 'server', 'request', 'INVITE', undefined],
      ['server', 'browser', 'response', '200 OK', 200],
      ['browser', 'bridge', 'request', 'INVITE', undefined],
      ['bridge', 'bridge', 'refusal', '', 403],
      // The bridge's own answer comes from its lane, not the server's.
      ['bridge', 'browser', 'response', '403 Forbidden', 403],
      ['browser', 'bridge', 'request', 'ACK', undefined],
      ['bridge', 'bridge', 'refusal', '', undefined],
    ]);
  });

  it('ties the bridge’s copy to the request it forwarded', () => {
    const [sent, forwarded, ok] = flowSteps(log);
    expect(forwarded?.transaction).toBe(sent?.transaction);
    expect(ok?.transaction).toBe(sent?.transaction);
  });
});

describe('statusClass', () => {
  it.each([
    [100, 'provisional'],
    [183, 'provisional'],
    [200, 'success'],
    [302, 'redirect'],
    [404, 'failure'],
    [603, 'failure'],
  ] as const)('puts %i in %s', (status, kind) => {
    expect(statusClass(status)).toBe(kind);
  });
});
