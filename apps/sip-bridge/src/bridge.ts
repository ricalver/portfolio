/**
 * The bridge itself: a WebSocket server for browsers that, for each connection with a good call
 * token, opens one WebSocket to Asterisk and passes SIP between them under {@link CallPolicy}.
 *
 * A handshake is refused, before any SIP is read and before Asterisk hears of it, for a wrong
 * path, a missing `sip` subprotocol, a full bridge, or a token that is missing, bad, expired,
 * used, from before a restart, or from a visitor who already has a call up. Refusals write a
 * short HTTP status and destroy the socket at once. Slow or oversized handshakes hit Node's
 * header limits ({@link handshakeLimits}).
 *
 * An open connection is closed when it sends no INVITE within `inviteWaitSeconds`, sends
 * more than {@link maxFramesPerWindow} frames in {@link frameWindowSeconds}, has
 * {@link maxRefusedFrames} frames refused, sends a binary or oversized frame, or reaches
 * `maxCallSeconds`. Audio does not pass here; it goes through the TURN relay (M2c).
 *
 * Volumetric floods are Cloudflare's to absorb in front of the site (ADR 0014); these limits
 * keep one client from tying up the bridge or Asterisk.
 *
 * @packageDocumentation
 */

import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { RawData } from 'ws';
import type { BridgeConfig } from './config.ts';
import { CallPolicy } from './policy.ts';
import { isKeepalive } from './sip.ts';
import { TokenGate } from './token.ts';

/** The path browsers connect to. */
export const bridgePath = '/sip';
/** The WebSocket subprotocol for SIP (RFC 7118). */
export const sipProtocol = 'sip';
/** The largest frame accepted from either side, in bytes. A WebRTC offer is under 10 KB. */
export const maxFrameBytes = 64 * 1024;
/** The most frames a browser may send per {@link frameWindowSeconds}. A call needs about 5. */
export const maxFramesPerWindow = 50;
/** The window for {@link maxFramesPerWindow}, in seconds. */
export const frameWindowSeconds = 10;
/** Refused frames after which the bridge gives up on a connection. */
export const maxRefusedFrames = 5;
/** Limits on the HTTP request that opens a WebSocket. */
export const handshakeLimits = {
  /** Time to send the whole request head, in milliseconds. */
  headersTimeout: 5_000,
  /** Time for the whole request, in milliseconds. */
  requestTimeout: 5_000,
  /** The most request headers read. */
  maxHeadersCount: 40,
  /** The largest request head, in bytes. */
  maxHeaderSize: 8 * 1024,
} as const;
/** How long the bridge waits for Asterisk's WebSocket to open, in milliseconds. */
export const asteriskTimeoutMs = 5_000;

/** One line of the bridge's log. Never holds a token or a SIP message. */
export interface BridgeEvent {
  /** What happened. */
  readonly event: 'refused' | 'open' | 'blocked' | 'closed';
  /** More detail, such as why a connection was refused. */
  readonly detail?: string;
}

/** Where the bridge reports what happens; JSON lines on stdout in production. */
export type BridgeLog = (entry: BridgeEvent) => void;

/** A running bridge. */
export interface Bridge {
  /** The HTTP server, already listening. */
  readonly server: Server;
  /** How many calls are open now. */
  readonly openCalls: () => number;
  /** Closes every call and stops listening. */
  readonly close: () => Promise<void>;
}

const statusText: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  404: 'Not Found',
  429: 'Too Many Requests',
  503: 'Service Unavailable',
};

/**
 * Starts the bridge.
 *
 * @param config - Its settings.
 * @param log - Where to report connections; quiet by default.
 * @returns The running bridge, once it is listening.
 */
export async function startBridge(
  config: BridgeConfig,
  log: BridgeLog = () => {},
): Promise<Bridge> {
  const gate = new TokenGate(config.tokenSecret);
  const sockets = new Set<WebSocket>();
  /** Visitors (the token's `sub`) with a call up; each may have one at a time. */
  const visitors = new Set<string>();
  // Counts connections from the moment their token check starts, so a burst can't overshoot.
  let reserved = 0;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: maxFrameBytes,
    handleProtocols: (protocols) => (protocols.has(sipProtocol) ? sipProtocol : false),
  });

  const server = createServer(
    {
      maxHeaderSize: handshakeLimits.maxHeaderSize,
      // Check for slow handshakes every second, not Node's default 30.
      connectionsCheckingInterval: 1_000,
    },
    (request, response) => {
      // A health check for Docker; nothing else is served over plain HTTP.
      const ok = request.method === 'GET' && request.url === '/healthz';
      response.writeHead(ok ? 200 : 404, { 'Content-Type': 'text/plain' }).end(ok ? 'ok' : '');
    },
  );
  server.headersTimeout = handshakeLimits.headersTimeout;
  server.requestTimeout = handshakeLimits.requestTimeout;
  server.maxHeadersCount = handshakeLimits.maxHeadersCount;

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // A client that resets the connection mid-handshake must not crash the bridge.
    socket.on('error', () => socket.destroy());
    const refuse = (status: number, detail: string): void => {
      log({ event: 'refused', detail });
      if (socket.writable) {
        socket.write(
          `HTTP/1.1 ${status} ${statusText[status] ?? 'Error'}\r\nConnection: close\r\n\r\n`,
        );
      }
      socket.destroy();
    };
    const url = new URL(request.url ?? '/', 'http://bridge');
    if (url.pathname !== bridgePath) return refuse(404, 'path');
    const protocols = (request.headers['sec-websocket-protocol'] ?? '').split(',');
    if (!protocols.map((name) => name.trim()).includes(sipProtocol)) {
      return refuse(400, 'protocol');
    }
    if (reserved >= config.maxCalls) return refuse(503, 'full');
    reserved += 1;
    const release = (): void => {
      reserved -= 1;
    };

    void gate.admit(url.searchParams.get('token')).then((check) => {
      if (!check.ok) {
        release();
        return refuse(check.problem === 'busy' ? 503 : 401, `token ${check.problem}`);
      }
      if (check.visitor !== null && visitors.has(check.visitor)) {
        release();
        return refuse(429, 'visitor has a call');
      }
      // The browser may have given up while the token was checked.
      if (socket.destroyed) return release();
      const visitor = check.visitor;
      if (visitor !== null) visitors.add(visitor);
      wss.handleUpgrade(request, socket, head, (browser) => {
        sockets.add(browser);
        browser.once('close', () => {
          sockets.delete(browser);
          if (visitor !== null) visitors.delete(visitor);
          release();
        });
        connect(browser, config, log);
      });
    });
  });

  await new Promise<void>((resolve) => server.listen(config.port, resolve));
  return {
    server,
    openCalls: () => sockets.size,
    close: async () => {
      for (const socket of sockets) socket.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Joins one browser to its own Asterisk connection until either side closes. */
function connect(browser: WebSocket, config: BridgeConfig, log: BridgeLog): void {
  const policy = new CallPolicy(config.extension);
  const asterisk = new WebSocket(config.asteriskUrl, sipProtocol, {
    maxPayload: maxFrameBytes,
    handshakeTimeout: asteriskTimeoutMs,
  });
  const waiting: string[] = [];
  let refused = 0;
  // A fixed window, counted in step with each frame: it must not await anything, so SIP
  // frames stay in the order the browser sent them.
  let windowStart = Date.now();
  let framesInWindow = 0;
  log({ event: 'open' });

  const timers: NodeJS.Timeout[] = [];
  const end = (code: number, detail: string): void => {
    for (const timer of timers) clearTimeout(timer);
    if (browser.readyState === WebSocket.OPEN) browser.close(code, detail);
    if (asterisk.readyState === WebSocket.OPEN || asterisk.readyState === WebSocket.CONNECTING) {
      asterisk.terminate();
    }
  };
  timers.push(
    setTimeout(() => end(1000, 'call time limit'), config.maxCallSeconds * 1000),
    setTimeout(() => {
      if (!policy.calling) end(1008, 'no call');
    }, config.inviteWaitSeconds * 1000),
  );

  browser.on('message', (data: RawData, isBinary: boolean) => {
    const now = Date.now();
    if (now - windowStart >= frameWindowSeconds * 1000) {
      windowStart = now;
      framesInWindow = 0;
    }
    framesInWindow += 1;
    if (framesInWindow > maxFramesPerWindow) {
      log({ event: 'blocked', detail: 'too many frames' });
      return end(1008, 'too many frames');
    }
    if (isBinary) {
      log({ event: 'blocked', detail: 'binary frame' });
      return end(1003, 'SIP frames are text');
    }
    const text = data.toString();
    // A keep-alive counts toward the frame limit but is neither forwarded nor refused.
    if (isKeepalive(text)) return;
    const verdict = policy.check(text);
    if (!verdict.forward) {
      log({ event: 'blocked', detail: verdict.reason });
      if (verdict.reply) browser.send(verdict.reply);
      refused += 1;
      if (refused >= maxRefusedFrames) end(1008, 'too many refused frames');
      return;
    }
    if (asterisk.readyState === WebSocket.OPEN) asterisk.send(text);
    else waiting.push(text);
  });
  asterisk.on('open', () => {
    for (const text of waiting.splice(0)) asterisk.send(text);
  });
  asterisk.on('message', (data: RawData, isBinary: boolean) => {
    if (!isBinary && browser.readyState === WebSocket.OPEN) browser.send(data.toString());
  });
  asterisk.on('error', () => end(1011, 'asterisk unreachable'));
  asterisk.on('close', () => end(1000, 'asterisk closed'));
  browser.on('error', () => end(1002, 'browser error'));
  browser.on('close', () => {
    end(1000, 'browser closed');
    log({ event: 'closed' });
  });
}
