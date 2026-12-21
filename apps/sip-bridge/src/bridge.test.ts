import { connect as tcpConnect } from 'node:net';
import type { AddressInfo } from 'node:net';
import { SignJWT } from 'jose';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { maxFramesPerWindow, maxRefusedFrames, startBridge } from './bridge.ts';
import { parseFrame } from './sip.ts';
import type { Bridge, BridgeEvent } from './bridge.ts';
import { tokenAudience, tokenIssuer } from './token.ts';
import { sipRequest } from './test-messages.ts';

const secret = new TextEncoder().encode('a-test-secret-that-is-long-enough-1234');
let ids = 0;

function token(visitor?: string): Promise<string> {
  ids += 1;
  const jwt = new SignJWT({});
  if (visitor) jwt.setSubject(visitor);
  return jwt
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(tokenIssuer)
    .setAudience(tokenAudience)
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
  limits: { maxCalls?: number; maxCallSeconds?: number; inviteWaitSeconds?: number } = {},
) {
  const asterisk = await fakeAsterisk();
  running.push(asterisk);
  const events: BridgeEvent[] = [];
  const bridge: Bridge = await startBridge(
    {
      port: 0,
      asteriskUrl: asterisk.url,
      tokenSecret: secret,
      extension: 'ivr',
      maxCalls: limits.maxCalls ?? 3,
      maxCallSeconds: limits.maxCallSeconds ?? 60,
      inviteWaitSeconds: limits.inviteWaitSeconds ?? 30,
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
    // Asterisk gets exactly the message the bridge checked, byte for byte.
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
    browser.send(sipRequest('INVITE'));
    for (let count = 0; count < maxFramesPerWindow; count += 1) {
      browser.send(sipRequest('INVITE'));
    }
    expect(await closed).toBe('too many frames');
    expect(asterisk.received.length).toBeLessThanOrEqual(maxFramesPerWindow);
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
