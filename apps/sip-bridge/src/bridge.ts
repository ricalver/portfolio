/**
 * The bridge itself: a WebSocket server for browsers that, for each connection with a good call
 * token, opens one WebSocket to Asterisk and passes SIP between them under {@link CallPolicy}.
 *
 * Limits, all checked before Asterisk sees anything: a token per connection, used once; at most
 * `maxCalls` connections at a time; each closed after `maxCallSeconds`; frames up to
 * {@link maxFrameBytes}. Audio does not pass here; it goes through the TURN relay (M2c).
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
import { TokenGate } from './token.ts';

/** The path browsers connect to. */
export const bridgePath = '/sip';
/** The WebSocket subprotocol for SIP (RFC 7118). */
export const sipProtocol = 'sip';
/** The largest frame accepted from either side, in bytes. A WebRTC offer is under 10 KB. */
export const maxFrameBytes = 64 * 1024;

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
  // Counts connections from the moment their token check starts, so a burst can't overshoot.
  let reserved = 0;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: maxFrameBytes,
    handleProtocols: (protocols) => (protocols.has(sipProtocol) ? sipProtocol : false),
  });

  const server = createServer((request, response) => {
    // A health check for Docker; nothing else is served over plain HTTP.
    const ok = request.method === 'GET' && request.url === '/healthz';
    response.writeHead(ok ? 200 : 404, { 'Content-Type': 'text/plain' }).end(ok ? 'ok' : '');
  });

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuse = (status: number, detail: string): void => {
      log({ event: 'refused', detail });
      socket.end(`HTTP/1.1 ${status} ${statusText(status)}\r\nConnection: close\r\n\r\n`);
    };
    const url = new URL(request.url ?? '/', 'http://bridge');
    if (url.pathname !== bridgePath) return refuse(404, 'path');
    const protocols = (request.headers['sec-websocket-protocol'] ?? '').split(',');
    if (!protocols.map((name) => name.trim()).includes(sipProtocol)) {
      return refuse(400, 'protocol');
    }
    if (reserved >= config.maxCalls) return refuse(503, 'full');
    reserved += 1;
    void gate.admit(url.searchParams.get('token')).then((check) => {
      if (!check.ok) {
        reserved -= 1;
        return refuse(401, `token ${check.problem}`);
      }
      // The browser may have given up while the token was checked.
      if (socket.destroyed) {
        reserved -= 1;
        return;
      }
      wss.handleUpgrade(request, socket, head, (browser) => {
        sockets.add(browser);
        browser.once('close', () => {
          sockets.delete(browser);
          reserved -= 1;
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
  const asterisk = new WebSocket(config.asteriskUrl, sipProtocol, { maxPayload: maxFrameBytes });
  const waiting: string[] = [];
  log({ event: 'open' });

  const end = (detail: string): void => {
    clearTimeout(timer);
    if (browser.readyState === WebSocket.OPEN) browser.close(1000, detail);
    if (asterisk.readyState === WebSocket.OPEN || asterisk.readyState === WebSocket.CONNECTING) {
      asterisk.terminate();
    }
  };
  const timer = setTimeout(() => end('call time limit'), config.maxCallSeconds * 1000);

  browser.on('message', (data: RawData, isBinary: boolean) => {
    const text = isBinary ? '' : data.toString();
    const verdict = policy.check(text);
    if (!verdict.forward) {
      log({ event: 'blocked', detail: verdict.reason });
      if (verdict.reply) browser.send(verdict.reply);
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
  asterisk.on('error', () => end('asterisk unreachable'));
  asterisk.on('close', () => end('asterisk closed'));
  browser.on('error', () => end('browser error'));
  browser.on('close', () => {
    end('browser closed');
    log({ event: 'closed' });
  });
}

function statusText(status: number): string {
  return (
    { 400: 'Bad Request', 401: 'Unauthorized', 404: 'Not Found', 503: 'Service Unavailable' }[
      status
    ] ?? 'Error'
  );
}
