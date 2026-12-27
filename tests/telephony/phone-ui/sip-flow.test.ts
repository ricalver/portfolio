/**
 * Tests for turning a call's SIP log into the steps of its ladder diagram.
 *
 * @packageDocumentation
 */

import type { LoggedMessage } from '@/apps/sip-phone/core/call-history';
import {
  appLegType,
  flowLanes,
  flowMedia,
  flowSteps,
  readAppLeg,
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

describe('Asterisk’s summary of its call to an app', () => {
  const summary = (body: string, type = appLegType) =>
    [
      'MESSAGE sip:visitor@h7k2.invalid SIP/2.0',
      'Call-ID: a1',
      'CSeq: 9 MESSAGE',
      `Content-Type: ${type}`,
      '',
      body,
    ].join('\r\n');
  const log = [
    message('sent', 'INVITE sip:ivr@localhost SIP/2.0\nCall-ID: a1\nCSeq: 1 INVITE', 10),
    message('forwarded', 'INVITE sip:ivr@localhost SIP/2.0\nCall-ID: a1\nCSeq: 1 INVITE', 12),
    message('received', summary('event=invite'), 5000),
    message('sent', 'SIP/2.0 200 OK\nCall-ID: a1\nCSeq: 9 MESSAGE', 5001),
    message('received', summary('event=answered&ring=300&talk=4000&by=ivr'), 9400),
  ];

  it('reads only MESSAGE requests of its own type, with fields it understands', () => {
    const read = (text: string) => readAppLeg(splitSipMessage(text));
    expect(read(summary('event=invite'))).toEqual({ event: 'invite' });
    expect(read(summary('event=answered&ring=300&talk=4000&by=app'))).toEqual({
      event: 'answered',
      ringMs: 300,
      talkMs: 4000,
      by: 'app',
    });
    expect(read(summary('event=failed&status=NOANSWER'))).toEqual({
      event: 'failed',
      status: 'NOANSWER',
    });
    expect(read(summary('event=invite', 'text/plain'))).toBeUndefined();
    expect(read(summary('event=answered&ring=-1&talk=4000&by=ivr'))).toBeUndefined();
    expect(read(summary('event=answered&ring=3&talk=4&by=someone'))).toBeUndefined();
    expect(read(summary('event=failed&status=<b>'))).toBeUndefined();
    expect(read(summary('event=boom'))).toBeUndefined();
    expect(
      read('SIP/2.0 200 OK\r\nContent-Type: ' + appLegType + '\r\n\r\nevent=invite'),
    ).toBeUndefined();
  });

  it('adds an App lane after the server', () => {
    expect(flowLanes({ kind: 'bridge' }, log)).toEqual(['browser', 'bridge', 'server', 'app']);
    // Without the bridge's copy the server still gets a lane, for the app's calls to go to.
    expect(flowLanes({ kind: 'bridge' }, log.slice(2))).toEqual([
      'browser',
      'bridge',
      'server',
      'app',
    ]);
  });

  it('draws the IVR’s call to the app at the times Asterisk gives', () => {
    const steps = flowSteps(log).map(({ from, to, label, message, summary }) => [
      from,
      to,
      label,
      message.at,
      summary ?? false,
    ]);
    expect(steps).toEqual([
      ['browser', 'bridge', 'INVITE', 10, false],
      ['bridge', 'server', 'INVITE', 12, false],
      // The summary at the same time as its MESSAGE comes after it.
      ['server', 'browser', 'MESSAGE', 5000, false],
      ['server', 'app', 'INVITE', 5000, true],
      ['browser', 'bridge', '200 OK', 5001, false],
      ['app', 'server', '200 OK', 5300, true],
      ['server', 'app', 'ACK', 5300, true],
      // The IVR hung up the app's leg (the caller pressed 0).
      ['server', 'app', 'BYE', 9300, true],
      ['app', 'server', '200 OK', 9300, true],
      ['server', 'browser', 'MESSAGE', 9400, false],
    ]);
  });

  it('ties the app’s answer to the IVR’s INVITE, and its BYE to the BYE’s answer', () => {
    const app = flowSteps(log).filter((step) => step.summary);
    const [invite, ok, ack, bye, byeOk] = app;
    expect(ok?.transaction).toBe(invite?.transaction);
    expect(ack?.transaction).not.toBe(invite?.transaction);
    expect(byeOk?.transaction).toBe(bye?.transaction);
  });

  it('shows a dial the app never answered as a failure from the app', () => {
    const failed = flowSteps([
      message('received', summary('event=invite'), 100),
      message('received', summary('event=failed&status=NOANSWER'), 2100),
    ]).filter((step) => step.summary);
    expect(failed.map(({ from, to, label, status }) => [from, to, label, status])).toEqual([
      ['server', 'app', 'INVITE', undefined],
      ['app', 'server', '480 NOANSWER', 480],
    ]);
  });
});

describe('flowMedia', () => {
  const offer =
    'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111 0\r\na=candidate:1 1 udp 1 [IPv4] 3478 typ relay';
  const answer = 'v=0\r\nm=audio 4000 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2';
  const call = (id: string, extra: LoggedMessage[] = []) => [
    message('sent', `INVITE sip:ivr@x SIP/2.0\r\nCall-ID: ${id}\r\nCSeq: 1 INVITE\r\n\r\n${offer}`),
    message('received', `SIP/2.0 100 Trying\r\nCall-ID: ${id}\r\nCSeq: 1 INVITE`),
    message('received', `SIP/2.0 200 OK\r\nCall-ID: ${id}\r\nCSeq: 1 INVITE\r\n\r\n${answer}`),
    message('sent', `ACK sip:ivr@x SIP/2.0\r\nCall-ID: ${id}\r\nCSeq: 1 ACK`),
    ...extra,
    message('received', `BYE sip:v@x SIP/2.0\r\nCall-ID: ${id}\r\nCSeq: 2 BYE`),
  ];

  it('starts the audio at the ACK, ends it at the BYE, with the codec and the relay', () => {
    expect(flowMedia(flowSteps(call('a')))).toEqual([
      { after: 3, until: 4, codec: 'opus/48000/2', relay: true },
    ]);
  });

  it('draws one stretch per answered call, and none for an answer without SDP', () => {
    const plain = [
      message('sent', 'INVITE sip:ivr@x SIP/2.0\r\nCall-ID: b\r\nCSeq: 1 INVITE'),
      message('received', 'SIP/2.0 486 Busy Here\r\nCall-ID: b\r\nCSeq: 1 INVITE'),
    ];
    expect(flowMedia(flowSteps([...plain, ...call('c')]))).toEqual([
      { after: 5, until: 6, codec: 'opus/48000/2', relay: true },
    ]);
  });

  it('says no relay when the browser offered its own addresses too', () => {
    const steps = flowSteps(
      call('d').map((each, index) =>
        index === 0
          ? { ...each, text: `${each.text}\r\na=candidate:2 1 udp 2 [IPv4] 5000 typ host` }
          : each,
      ),
    );
    expect(flowMedia(steps)[0]?.relay).toBe(false);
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
