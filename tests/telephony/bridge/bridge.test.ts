import { connect as tcpConnect, createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { SignJWT } from 'jose';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { startBridge } from '@portfolio/sip-bridge/bridge';
import { parseFrame } from '@portfolio/sip-bridge/sip';
import type { Bridge, BridgeEvent } from '@portfolio/sip-bridge/bridge';
import { bridgeSettings, callbackSettings, tokenSettings } from '@portfolio/config/voice';
import {
  answerToAsterisk,
  asteriskRequest,
  disguisedInvites,
  sipRequest,
  sipResponse,
} from '@portfolio/telephony-tests/sip/sip-messages';

const { asteriskConnectSeconds, maxFramesPerWindow, maxRefusedFrames } = bridgeSettings;
const secret = new TextEncoder().encode('a-test-secret-that-is-long-enough-1234');
let ids = 0;

function token(visitor?: string): Promise<string> {
  ids += 1;
  const jwt = new SignJWT({});
  if (visitor) jwt.setSubject(visitor);
  return jwt
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(tokenSettings.issuer)
    .setAudience(tokenSettings.audience)
    .setIssuedAt()
    .setExpirationTime('1m')
    .setJti(`call-${ids}`)
    .sign(secret);
}

/** A stand-in for Asterisk's SIP WebSocket that records what reaches it. */
interface FakeAsterisk {
  readonly url: string;
  readonly received: string[];
  readonly sockets: WebSocket[];
  readonly close: () => Promise<void>;
}

async function fakeAsterisk(): Promise<FakeAsterisk> {
  const server = new WebSocketServer({ port: 0, handleProtocols: () => 'sip' });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const received: string[] = [];
  const sockets: WebSocket[] = [];
  server.on('connection', (socket) => {
    sockets.push(socket);
    socket.on('message', (data) => received.push(data.toString()));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `ws://127.0.0.1:${port}/ws`,
    received,
    sockets,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

const running: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  for (const item of running.splice(0).reverse()) await item.close();
});

async function setUp(
  limits: {
    maxCalls?: number;
    maxCallSeconds?: number;
    inviteWaitSeconds?: number;
    callEndGraceSeconds?: number;
    asteriskUrl?: string;
    callbackDelaySeconds?: number;
    answerWindowSeconds?: number;
  } = {},
) {
  const asterisk = await fakeAsterisk();
  running.push(asterisk);
  const events: BridgeEvent[] = [];
  const bridge: Bridge = await startBridge(
    {
      port: 0,
      asteriskUrl: limits.asteriskUrl ?? asterisk.url,
      tokenSecret: secret,
      extension: 'ivr',
      maxCalls: limits.maxCalls ?? 3,
      maxCallSeconds: limits.maxCallSeconds ?? 60,
      inviteWaitSeconds: limits.inviteWaitSeconds ?? 30,
      callEndGraceSeconds: limits.callEndGraceSeconds ?? 30,
      callback: {
        ...callbackSettings,
        ...(limits.callbackDelaySeconds === undefined
          ? {}
          : {
              minDelaySeconds: limits.callbackDelaySeconds,
              defaultDelaySeconds: limits.callbackDelaySeconds,
            }),
        answerWindowSeconds: limits.answerWindowSeconds ?? 30,
      },
    },
    (entry) => events.push(entry),
  );
  running.push(bridge);
  const { port } = bridge.server.address() as AddressInfo;
  const open = (query: string, protocol = 'sip') =>
    new WebSocket(`ws://127.0.0.1:${port}/sip${query}`, protocol);
  return { asterisk, bridge, events, open, port };
}

/** Resolves once the socket opens, or with the HTTP status that refused it. */
function opened(socket: WebSocket): Promise<'open' | number> {
  return new Promise((resolve) => {
    socket.once('open', () => resolve('open'));
    socket.once('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
    socket.once('error', () => resolve(0));
  });
}

function nextMessage(socket: WebSocket): Promise<string> {
  return new Promise((resolve) => socket.once('message', (data) => resolve(data.toString())));
}

/**
 * Sends a raw WebSocket handshake for `path` (default `/sip`) and resolves with the HTTP status
 * line the bridge answers with, once it closes the socket. `headers` replaces the standard ones
 * by name.
 */
async function rawHandshake(
  port: number,
  query: string,
  headers: Record<string, string | undefined> = {},
  method = 'GET',
  path = '/sip',
): Promise<string> {
  const lines = {
    Host: 'x',
    Upgrade: 'websocket',
    Connection: 'Upgrade',
    'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version': '13',
    'Sec-WebSocket-Protocol': 'sip',
    ...headers,
  };
  const raw = tcpConnect(port, '127.0.0.1');
  raw.on('error', () => {});
  await new Promise<void>((resolve) => raw.once('connect', resolve));
  let answer = '';
  raw.on('data', (data) => (answer += data.toString()));
  const closed = new Promise<void>((resolve) => raw.once('close', () => resolve()));
  const head = Object.entries(lines)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join('');
  raw.write(`${method} ${path}${query} HTTP/1.1\r\n${head}\r\n`);
  await closed;
  return answer.split('\r\n')[0] ?? '';
}

async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !check(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(check()).toBe(true);
}

describe('the bridge', () => {
  it('passes a call to the IVR through to Asterisk, and Asterisk replies back', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    expect(await opened(browser)).toBe('open');
    browser.send(sipRequest('INVITE'));
    await until(() => asterisk.received.length === 1);
    // Asterisk gets the frame the bridge rebuilt from what it checked: here, the same text.
    expect(asterisk.received[0]).toBe(sipRequest('INVITE'));
    expect(parseFrame(asterisk.received[0] ?? '')).toEqual(parseFrame(sipRequest('INVITE')));

    const reply = nextMessage(browser);
    asterisk.sockets[0]?.send('SIP/2.0 100 Trying\r\n\r\n');
    expect(await reply).toBe('SIP/2.0 100 Trying\r\n\r\n');
  });

  it('answers a call to another extension itself, and Asterisk never sees it', async () => {
    const { asterisk, open, events } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const reply = nextMessage(browser);
    browser.send(sipRequest('INVITE', { user: '911' }));
    expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 403 Forbidden');
    expect(asterisk.received).toEqual([]);
    expect(events).toContainEqual({ event: 'blocked', detail: 'extension 911' });
  });

  it.each([
    ['no token', ''],
    ['a bad token', '?token=not-a-jwt'],
  ])('refuses a connection with %s', async (_name, query) => {
    const { open, asterisk } = await setUp();
    expect(await opened(open(query))).toBe(401);
    expect(asterisk.sockets).toEqual([]);
  });

  it('refuses a token used twice', async () => {
    const { open } = await setUp();
    const once = await token();
    const first = open(`?token=${once}`);
    running.push({ close: async () => first.terminate() });
    expect(await opened(first)).toBe('open');
    expect(await opened(open(`?token=${once}`))).toBe(401);
  });

  it('refuses another path', async () => {
    const { port } = await setUp();
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${await token()}`, 'sip');
    expect(await opened(socket)).toBe(404);
  });

  it.each(['//', '//[', 'http://[::1'])(
    'refuses the request-target %s with 400 and keeps serving',
    async (target) => {
      const { port, open } = await setUp();
      expect(await rawHandshake(port, '', {}, 'GET', target)).toBe('HTTP/1.1 400 Bad Request');
      expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
      const next = open(`?token=${await token()}`);
      running.push({ close: async () => next.terminate() });
      expect(await opened(next)).toBe('open');
    },
  );

  it('refuses a connection without the SIP subprotocol', async () => {
    const { open, asterisk } = await setUp();
    expect(await opened(open(`?token=${await token()}`, 'chat'))).toBe(400);
    expect(asterisk.sockets).toEqual([]);
  });

  it('turns away connections past the limit, then admits one when a call ends', async () => {
    const { open, bridge } = await setUp({ maxCalls: 2 });
    const calls = [open(`?token=${await token()}`), open(`?token=${await token()}`)];
    expect(await Promise.all(calls.map(opened))).toEqual(['open', 'open']);
    expect(await opened(open(`?token=${await token()}`))).toBe(503);

    calls[0]?.close();
    await until(() => bridge.openCalls() === 1);
    const next = open(`?token=${await token()}`);
    expect(await opened(next)).toBe('open');
    for (const socket of [...calls, next]) socket.terminate();
  });

  it('counts a burst of connections before their tokens are checked', async () => {
    const { open } = await setUp({ maxCalls: 2 });
    const tokens = await Promise.all([token(), token(), token(), token(), token()]);
    const sockets = tokens.map((value) => open(`?token=${value}`));
    const results = await Promise.all(sockets.map(opened));
    expect(results.filter((result) => result === 'open')).toHaveLength(2);
    expect(results.filter((result) => result === 503)).toHaveLength(3);
    for (const socket of sockets) socket.terminate();
  });

  it('ends a call at the time limit', async () => {
    const { open, asterisk } = await setUp({ maxCallSeconds: 1 });
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    const closed = new Promise<string>((resolve) =>
      browser.once('close', (_code, reason) => resolve(reason.toString())),
    );
    expect(await closed).toBe('call time limit');
    await until(() => asterisk.sockets[0]?.readyState === WebSocket.CLOSED);
  });

  it('closes the browser when Asterisk goes away', async () => {
    const { open, asterisk } = await setUp();
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    await until(() => asterisk.sockets.length === 1);
    const closed = new Promise<void>((resolve) => browser.once('close', () => resolve()));
    asterisk.sockets[0]?.terminate();
    await closed;
  });

  it('gives up on an Asterisk that never answers', async () => {
    const silent = createServer();
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port: silentPort } = silent.address() as AddressInfo;
    running.push({ close: async () => void silent.close() });
    const { open } = await setUp({ asteriskUrl: `ws://127.0.0.1:${silentPort}/ws` });
    const browser = open(`?token=${await token()}`);
    expect(await opened(browser)).toBe('open');
    const started = Date.now();
    const code = await new Promise((resolve) => browser.once('close', resolve));
    expect(code).toBe(1011);
    const seconds = (Date.now() - started) / 1000;
    expect(seconds).toBeGreaterThan(asteriskConnectSeconds - 1);
    expect(seconds).toBeLessThan(asteriskConnectSeconds + 3);
  }, 30_000);

  it('answers the health check', async () => {
    const { port } = await setUp();
    const response = await fetch(`http://127.0.0.1:${port}/healthz`);
    expect(response.status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
  });

  it('refuses a frame with a second message hidden in it, and Asterisk gets neither', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    await until(() => asterisk.sockets.length === 1);
    const reply = nextMessage(browser);
    browser.send(sipRequest('INVITE') + sipRequest('OPTIONS', { callId: 'smuggled' }));
    expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 400 Bad Request');

    // The same call, sent alone, still goes through, and is the only thing Asterisk sees.
    browser.send(sipRequest('INVITE'));
    await until(() => asterisk.received.length === 1);
    expect(asterisk.received).toEqual([sipRequest('INVITE')]);
  });

  it('survives an INVITE with a bad %-escape and keeps serving the connection', async () => {
    const { asterisk, open, bridge } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const reply = nextMessage(browser);
    browser.send(sipRequest('INVITE', { user: '%E0%A4%A' }));
    expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 400 Bad Request');
    browser.send(sipRequest('INVITE'));
    await until(() => asterisk.received.length === 1);
    expect(bridge.openCalls()).toBe(1);
  });

  it('holds each visitor to one call at a time', async () => {
    const { open } = await setUp();
    const first = open(`?token=${await token('visitor-a')}`);
    running.push({ close: async () => first.terminate() });
    expect(await opened(first)).toBe('open');
    expect(await opened(open(`?token=${await token('visitor-a')}`))).toBe(429);
    const other = open(`?token=${await token('visitor-b')}`);
    running.push({ close: async () => other.terminate() });
    expect(await opened(other)).toBe('open');
  });

  it('closes a connection that never starts a call', async () => {
    const { open, asterisk } = await setUp({ inviteWaitSeconds: 1 });
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    const closed = new Promise<[number, string]>((resolve) =>
      browser.once('close', (code, reason) => resolve([code, reason.toString()])),
    );
    expect(await closed).toEqual([1008, 'no call']);
    await until(() => asterisk.sockets[0]?.readyState === WebSocket.CLOSED);
  });

  it('closes a connection that floods it with frames', async () => {
    const { open, asterisk } = await setUp();
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    const closed = new Promise<string>((resolve) =>
      browser.once('close', (_code, reason) => resolve(reason.toString())),
    );
    // Keep-alives are neither forwarded nor refused, but they count toward the limit.
    browser.send(sipRequest('INVITE'));
    for (let count = 0; count < maxFramesPerWindow; count += 1) browser.send('\r\n\r\n');
    expect(await closed).toBe('too many frames');
    // The INVITE may still have been waiting for Asterisk's socket; nothing else gets there.
    expect(asterisk.received.every((text) => text === sipRequest('INVITE'))).toBe(true);
    expect(asterisk.received.length).toBeLessThanOrEqual(1);
  });

  it('closes a connection after too many refused frames', async () => {
    const { open, asterisk } = await setUp();
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    const closed = new Promise<string>((resolve) =>
      browser.once('close', (_code, reason) => resolve(reason.toString())),
    );
    for (let count = 0; count < maxRefusedFrames; count += 1) browser.send('garbage');
    expect(await closed).toBe('too many refused frames');
    expect(asterisk.received).toEqual([]);
  });

  it('cuts off a client that ignores the close, and logs nothing more it sends', async () => {
    const { open, events } = await setUp({ maxCalls: 1 });
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    // The library answers a close by itself; this client doesn't.
    browser.close = () => undefined;
    const closed = new Promise<void>((resolve) => browser.once('close', () => resolve()));
    for (let count = 0; count < maxRefusedFrames + 200; count += 1) browser.send('garbage');
    await until(() => events.some(({ event }) => event === 'closed'));
    await closed;

    expect(events.filter(({ event }) => event === 'blocked')).toHaveLength(maxRefusedFrames);
    const next = open(`?token=${await token()}`);
    running.push({ close: async () => next.terminate() });
    expect(await opened(next)).toBe('open');
  });

  it('closes a connection that sends a binary frame', async () => {
    const { open } = await setUp();
    const browser = open(`?token=${await token()}`);
    await opened(browser);
    const closed = new Promise<number>((resolve) => browser.once('close', resolve));
    browser.send(Buffer.from(sipRequest('INVITE')));
    expect(await closed).toBe(1003);
  });

  it('keeps running when a client resets mid-handshake', async () => {
    const { port, open } = await setUp();
    const raw = tcpConnect(port, '127.0.0.1');
    await new Promise<void>((resolve) => raw.once('connect', resolve));
    raw.write(
      `GET /sip?token=${await token()} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\n` +
        'Connection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' +
        'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: sip\r\n\r\n',
    );
    raw.resetAndDestroy();
    const next = open(`?token=${await token()}`);
    running.push({ close: async () => next.terminate() });
    expect(await opened(next)).toBe('open');
  });

  it('drops a handshake that is sent too slowly', async () => {
    const { port } = await setUp();
    const raw = tcpConnect(port, '127.0.0.1');
    running.push({ close: async () => void raw.destroy() });
    await new Promise<void>((resolve) => raw.once('connect', resolve));
    let answer = '';
    raw.on('data', (data) => (answer += data.toString()));
    raw.write('GET /sip HTTP/1.1\r\nHost: x\r\n');
    const started = Date.now();
    await new Promise<void>((resolve) => raw.once('close', () => resolve()));
    expect(answer.startsWith('HTTP/1.1 408 ')).toBe(true);
    expect(Date.now() - started).toBeLessThan(8_000);
  }, 10_000);

  describe('never lets a failed handshake keep a call slot', () => {
    const broken: Array<[string, Record<string, string | undefined>, string?]> = [
      ['a bad key', { 'Sec-WebSocket-Key': 'bad' }],
      ['a key that is not 16 bytes', { 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZQ==' }],
      ['no key', { 'Sec-WebSocket-Key': undefined }],
      ['an old version', { 'Sec-WebSocket-Version': '8' }],
      ['an upgrade to another protocol', { Upgrade: 'h2c' }],
      ['a POST', {}, 'POST'],
    ];

    it.each(broken)('refuses %s before its token is used', async (_name, headers, method) => {
      const { port, open } = await setUp();
      const once = await token();
      expect(await rawHandshake(port, `?token=${once}`, headers, method)).toBe(
        'HTTP/1.1 400 Bad Request',
      );
      // The same token still opens a call, so the broken handshake didn't spend it.
      const browser = open(`?token=${once}`);
      running.push({ close: async () => browser.terminate() });
      expect(await opened(browser)).toBe('open');
    });

    it('still admits a call after more bad handshakes than it has slots', async () => {
      const { port, open } = await setUp({ maxCalls: 2 });
      for (const [, headers, method] of [...broken, ...broken]) {
        await rawHandshake(port, `?token=${await token('same-visitor')}`, headers, method);
      }
      // Bad tokens don't hold slots either.
      for (let count = 0; count < 3; count += 1) {
        expect(await rawHandshake(port, '?token=bad')).toBe('HTTP/1.1 401 Unauthorized');
      }
      const browsers = [
        open(`?token=${await token('same-visitor')}`),
        open(`?token=${await token()}`),
      ];
      for (const browser of browsers) running.push({ close: async () => browser.terminate() });
      expect(await Promise.all(browsers.map(opened))).toEqual(['open', 'open']);
    });

    it('frees the slot of every connection closed for bad frames', async () => {
      const { open } = await setUp({ maxCalls: 1 });
      for (let round = 0; round < 3; round += 1) {
        const browser = open(`?token=${await token()}`);
        expect(await opened(browser)).toBe('open');
        const closed = new Promise<void>((resolve) => browser.once('close', () => resolve()));
        for (let count = 0; count < maxRefusedFrames; count += 1) browser.send('garbage');
        await closed;
      }
      const last = open(`?token=${await token()}`);
      running.push({ close: async () => last.terminate() });
      expect(await opened(last)).toBe('open');
    });
  });

  describe('carries one call per connection', () => {
    it('refuses a new INVITE with the same Call-ID after BYE, and Asterisk never sees it', async () => {
      const { asterisk, open } = await setUp();
      const browser = open(`?token=${await token()}`);
      running.push({ close: async () => browser.terminate() });
      await opened(browser);
      browser.send(sipRequest('INVITE'));
      browser.send(sipRequest('BYE', { toTag: 'ast' }));
      await until(() => asterisk.received.length === 2);
      const reply = nextMessage(browser);
      browser.send(sipRequest('INVITE'));
      expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 403 Forbidden');
      expect(asterisk.received.map((text) => text.split(' ')[0])).toEqual(['INVITE', 'BYE']);
    });

    it.each(disguisedInvites)(
      'refuses a second INVITE during the call, and Asterisk never sees it: %s',
      async (_name, text) => {
        const { asterisk, open } = await setUp();
        const browser = open(`?token=${await token()}`);
        running.push({ close: async () => browser.terminate() });
        await opened(browser);
        browser.send(sipRequest('INVITE'));
        const reply = nextMessage(browser);
        browser.send(text);
        expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 400 Bad Request');
        // The first call is untouched: its BYE is the next thing Asterisk gets.
        const bye = sipRequest('BYE', { toTag: 'ast' });
        browser.send(bye);
        await until(() => asterisk.received.length === 2);
        expect(asterisk.received).toEqual([sipRequest('INVITE'), bye]);
      },
    );

    it('drops an ACK that hides an INVITE, and Asterisk gets neither', async () => {
      const { asterisk, open } = await setUp();
      const browser = open(`?token=${await token()}`);
      running.push({ close: async () => browser.terminate() });
      await opened(browser);
      const ack = sipRequest('ACK', { toTag: 'ast' });
      browser.send(sipRequest('INVITE'));
      browser.send(ack + sipRequest('INVITE', { user: '911' }));
      browser.send(ack);
      await until(() => asterisk.received.length === 2);
      expect(asterisk.received).toEqual([sipRequest('INVITE'), ack]);
    });

    it('refuses a new INVITE after Asterisk hangs up', async () => {
      const { asterisk, open } = await setUp();
      const browser = open(`?token=${await token()}`);
      running.push({ close: async () => browser.terminate() });
      await opened(browser);
      browser.send(sipRequest('INVITE'));
      await until(() => asterisk.received.length === 1);
      const bye = nextMessage(browser);
      asterisk.sockets[0]?.send(sipRequest('BYE', { toTag: 'ast' }));
      await bye;
      browser.send(sipResponse('200 OK'));
      await until(() => asterisk.received.length === 2);
      const reply = nextMessage(browser);
      browser.send(sipRequest('INVITE'));
      expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 403 Forbidden');
      expect(asterisk.received).toHaveLength(2);
    });

    it('closes the connection a little after its call ends', async () => {
      const { asterisk, open, bridge } = await setUp({ callEndGraceSeconds: 1 });
      const browser = open(`?token=${await token()}`);
      await opened(browser);
      const closed = new Promise<[number, string]>((resolve) =>
        browser.once('close', (code, reason) => resolve([code, reason.toString()])),
      );
      browser.send(sipRequest('INVITE'));
      browser.send(sipRequest('BYE', { toTag: 'ast' }));
      expect(await closed).toEqual([1000, 'call ended']);
      await until(() => asterisk.sockets[0]?.readyState === WebSocket.CLOSED);
      await until(() => bridge.openCalls() === 0);
    });
  });

  it('forwards the frame it checked, with the standard header names', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    browser.send(
      sipRequest('INVITE').replace('Call-ID:', 'i:').replace('Max-Forwards: ', 'max-forwards:'),
    );
    await until(() => asterisk.received.length === 1);
    expect(asterisk.received).toEqual([sipRequest('INVITE')]);
  });

  it('refuses a frame with a header it does not know, and Asterisk never sees it', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const reply = nextMessage(browser);
    browser.send(
      sipRequest('INVITE').replace('Max-Forwards: 69', 'Max-Forwards: 69\r\nRoute: <sip:x>'),
    );
    expect((await reply).split('\r\n')[0]).toBe('SIP/2.0 400 Bad Request');
    expect(asterisk.received).toEqual([]);
  });

  it('drops keep-alives without forwarding or counting them as refused', async () => {
    const { open, asterisk } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    for (let count = 0; count < maxRefusedFrames + 1; count += 1) browser.send('\r\n\r\n');
    browser.send(sipRequest('INVITE'));
    await until(() => asterisk.received.length === 1);
    expect(asterisk.received).toEqual([sipRequest('INVITE')]);
    expect(browser.readyState).toBe(WebSocket.OPEN);
  });
});

/** Collects every frame the browser gets, in order. */
function frames(socket: WebSocket): string[] {
  const all: string[] = [];
  socket.on('message', (data) => all.push(data.toString()));
  return all;
}

describe('the call return app (ADR 0044)', () => {
  const appCall = sipRequest('INVITE', { user: 'callback' });

  /** Opens a connection, calls the app, and hangs up from Asterisk's side. */
  async function calledBack(limits: Parameters<typeof setUp>[0] = {}) {
    const setup = await setUp({ callEndGraceSeconds: 1, ...limits });
    const browser = setup.open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const closed = new Promise<[number, string]>((resolve) =>
      browser.once('close', (code, reason) => resolve([code, reason.toString()])),
    );
    const heard: string[] = [];
    browser.on('message', (data) => heard.push(data.toString()));
    browser.send(appCall);
    await until(() => setup.asterisk.received.length === 1);
    setup.asterisk.sockets[0]?.send(sipRequest('BYE', { toTag: 'ast' }));
    await until(() => heard.length === 1);
    browser.send(sipResponse('200 OK'));
    await until(() => setup.asterisk.received.length === 2);
    const ivr = setup.asterisk.sockets[0];
    const callbackId = /X-Callback-Id: (\S+)/.exec(setup.asterisk.received[0] ?? '')?.[1];
    /** Asterisk's callback INVITE, with the id the bridge gave the app's call. */
    const callback = (callId = 'callback-1') =>
      asteriskRequest('INVITE', { callId, ...(callbackId === undefined ? {} : { callbackId }) });
    return { ...setup, browser, closed, heard, ivr, callback };
  }

  it('tells Asterisk the delay, keeps the connection for the callback, then closes', async () => {
    const { ivr, asterisk, browser, closed, heard, events, callback } = await calledBack();
    expect(asterisk.received[0]).toContain(
      `X-Callback-Delay: ${callbackSettings.defaultDelaySeconds}`,
    );
    // Past the call's grace time, the connection is still open for the callback.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(browser.readyState).toBe(WebSocket.OPEN);
    ivr?.send(callback());
    await until(() => heard.length === 2);
    expect(heard[1]).toBe(callback());
    browser.send(answerToAsterisk('200 OK'));
    await until(() => asterisk.received.length === 3);
    browser.send(sipRequest('BYE', { callId: 'callback-1', toTag: 'ast' }));
    expect(await closed).toEqual([1000, 'call ended']);
    expect(events.filter(({ event }) => event === 'callback')).toEqual([
      { event: 'callback', detail: `due in ${callbackSettings.defaultDelaySeconds} s` },
      { event: 'callback', detail: 'ringing' },
    ]);
  });

  /** Opens a connection, calls the app, and hangs up from the browser before Asterisk does. */
  async function hungUp() {
    const setup = await setUp({ callEndGraceSeconds: 1 });
    const browser = setup.open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const closed = new Promise<[number, string]>((resolve) =>
      browser.once('close', (code, reason) => resolve([code, reason.toString()])),
    );
    const heard: string[] = [];
    browser.on('message', (data) => heard.push(data.toString()));
    browser.send(appCall);
    browser.send(sipRequest('BYE', { toTag: 'ast' }));
    await until(() => setup.asterisk.received.length === 2);
    return { ...setup, browser, closed, heard };
  }

  it('closes the connection after the grace time when the visitor hangs up first', async () => {
    const { closed, events } = await hungUp();
    expect(await closed).toEqual([1000, 'call ended']);
    expect(events.filter(({ event }) => event === 'callback')).toEqual([]);
  });

  it("keeps the connection when Asterisk's BYE crosses the visitor's", async () => {
    const { asterisk, browser, heard } = await hungUp();
    asterisk.sockets[0]?.send(sipRequest('BYE', { toTag: 'ast' }));
    await until(() => heard.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(browser.readyState).toBe(WebSocket.OPEN);
  });

  it('closes the connection when the callback is late', async () => {
    const { browser, closed } = await calledBack({
      callbackDelaySeconds: 1,
      answerWindowSeconds: 1,
    });
    const start = Date.now();
    expect(await closed).toEqual([1000, 'no callback']);
    expect(Date.now() - start).toBeGreaterThan(1500);
    expect(browser.readyState).toBe(WebSocket.CLOSED);
  });

  it('answers a second callback itself, and the browser never sees it', async () => {
    const { ivr, asterisk, heard, callback } = await calledBack();
    ivr?.send(callback());
    await until(() => heard.length === 2);
    const before = asterisk.received.length;
    ivr?.send(callback('callback-2'));
    await until(() => asterisk.received.length === before + 1);
    expect(asterisk.received.at(-1)?.split('\r\n')[0]).toBe('SIP/2.0 486 Busy Here');
    expect(heard).toHaveLength(2);
  });

  it('never rings a browser that called the IVR', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}`);
    running.push({ close: async () => browser.terminate() });
    await opened(browser);
    const heard: string[] = [];
    browser.on('message', (data) => heard.push(data.toString()));
    browser.send(sipRequest('INVITE'));
    await until(() => asterisk.received.length === 1);
    asterisk.sockets[0]?.send(sipRequest('BYE', { toTag: 'ast' }));
    await until(() => heard.length === 1);
    asterisk.sockets[0]?.send(asteriskRequest('INVITE'));
    await until(() => asterisk.received.length === 2);
    expect(asterisk.received[1]?.split('\r\n')[0]).toBe('SIP/2.0 403 Forbidden');
    expect(heard).toHaveLength(1);
  });

  it('keeps out a request from Asterisk for no call of the connection', async () => {
    const { ivr, asterisk, heard } = await calledBack();
    const before = asterisk.received.length;
    ivr?.send(asteriskRequest('BYE', { callId: 'someone-else', toTag: 'v' }));
    await until(() => asterisk.received.length === before + 1);
    expect(asterisk.received.at(-1)?.split('\r\n')[0]).toBe(
      'SIP/2.0 481 Call/Transaction Does Not Exist',
    );
    expect(heard).toHaveLength(1);
  });
});

describe('the copy of its own leg (ADR 0042)', () => {
  it('sends what it forwarded, as JSON, only to a browser that asked', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}&copy=1`);
    running.push({ close: async () => browser.terminate() });
    const got = frames(browser);
    await opened(browser);
    browser.send(sipRequest('INVITE'));
    await until(() => got.length === 1);
    expect(JSON.parse(got[0] ?? '')).toEqual({ copy: 'forwarded', text: asterisk.received[0] });
    // Asterisk's own messages pass as they are, with no copy.
    asterisk.sockets[0]?.send('SIP/2.0 100 Trying\r\n\r\n');
    await until(() => got.length === 2);
    expect(got[1]).toBe('SIP/2.0 100 Trying\r\n\r\n');
  });

  it('says it refused a frame, with only its answer’s status, before the answer', async () => {
    const { asterisk, open } = await setUp();
    const browser = open(`?token=${await token()}&copy=1`);
    running.push({ close: async () => browser.terminate() });
    const got = frames(browser);
    await opened(browser);
    browser.send(sipRequest('INVITE', { user: '911' }));
    await until(() => got.length === 2);
    expect(JSON.parse(got[0] ?? '')).toEqual({ copy: 'refused', status: 403 });
    expect(got[1]?.split('\r\n')[0]).toBe('SIP/2.0 403 Forbidden');
    expect(asterisk.received).toEqual([]);
  });

  it('says it refused a frame it could not answer, with no status', async () => {
    const { open } = await setUp();
    const browser = open(`?token=${await token()}&copy=1`);
    running.push({ close: async () => browser.terminate() });
    const got = frames(browser);
    await opened(browser);
    // An ACK is never answered.
    browser.send(sipRequest('ACK'));
    await until(() => got.length === 1);
    expect(JSON.parse(got[0] ?? '')).toEqual({ copy: 'refused' });
  });

  it('sends no copy without copy=1, nor for other values', async () => {
    for (const query of ['', '&copy=yes']) {
      const { asterisk, open } = await setUp();
      const browser = open(`?token=${await token()}${query}`);
      running.push({ close: async () => browser.terminate() });
      const got = frames(browser);
      await opened(browser);
      browser.send(sipRequest('INVITE', { user: '911' }));
      browser.send(sipRequest('INVITE'));
      await until(() => asterisk.received.length === 1);
      await until(() => got.length >= 1);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(got.map((frame) => frame.split('\r\n')[0])).toEqual(['SIP/2.0 403 Forbidden']);
    }
  });
});
