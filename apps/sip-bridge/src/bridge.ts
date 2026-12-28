/**
 * The bridge itself: a WebSocket server for browsers that, for each connection with a good call
 * token, opens one WebSocket to Asterisk and passes SIP between them under {@link CallPolicy}.
 *
 * A handshake is refused, before any SIP is read and before Asterisk hears of it, for a wrong
 * path, a request that isn't a valid WebSocket upgrade (checked before the token, so a broken
 * handshake never uses one up), a missing `sip` subprotocol, a full bridge, or a token that is
 * missing, bad, expired, used, from before a restart, or from a visitor who already has a call
 * up. Refusals write a short HTTP status and destroy the socket at once. Slow or oversized
 * handshakes hit Node's header limits. A connection holds its call
 * slot from the moment its token check starts until its socket closes, however it closes, so
 * no failed handshake can leave a slot taken.
 *
 * An open connection is closed when it sends no INVITE within `inviteWaitSeconds`, sends
 * more than `maxFramesPerWindow` frames in `frameWindowSeconds`, has
 * `maxRefusedFrames` frames refused, sends a binary or oversized frame, or reaches
 * `maxCallSeconds`. It is also closed `callEndGraceSeconds` after its call ends, since a
 * connection carries one call only. The exception is a call to the call return app (ADR 0044):
 * the connection then stays open for its one callback from Asterisk, until the delay the
 * visitor picked plus `answerWindowSeconds`, and closes as usual after the callback ends.
 * `maxCallSeconds` still counts from the moment the connection opened. Audio does not pass here; it goes through the TURN relay (M2c).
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
import { bridgeSettings } from '@portfolio/config/voice';
import type { BridgeConfig } from './config.ts';
import { CallPolicy } from './policy.ts';
import { copyFrame, isKeepalive, type BridgeCopy } from './sip.ts';
import { TokenGate } from './token.ts';

/** The WebSocket subprotocol for SIP (RFC 7118). */
export const sipProtocol = 'sip';
/** How long a browser gets to answer the bridge's close before its connection is cut. */
const closeWaitSeconds = 1;
/** The most request headers read. */
const maxHeadersCount = 40;
// config/README.md says what each of these limits is for.
const {
  asteriskConnectSeconds,
  frameWindowSeconds,
  handshakeSeconds,
  maxFrameBytes,
  maxFramesPerWindow,
  maxHandshakeHeaderBytes,
  maxRefusedFrames,
  path: bridgePath,
} = bridgeSettings;

/** One line of the bridge's log. Never holds a token or a SIP message. */
export interface BridgeEvent {
  /** What happened. */
  readonly event: 'refused' | 'open' | 'blocked' | 'callback' | 'closed';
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
      maxHeaderSize: maxHandshakeHeaderBytes,
      // Check for slow handshakes every second, not Node's default 30.
      connectionsCheckingInterval: 1_000,
    },
    (request, response) => {
      // A health check for Docker; nothing else is served over plain HTTP.
      const ok = request.method === 'GET' && request.url === '/healthz';
      response.writeHead(ok ? 200 : 404, { 'Content-Type': 'text/plain' }).end(ok ? 'ok' : '');
    },
  );
  server.headersTimeout = handshakeSeconds * 1000;
  server.requestTimeout = handshakeSeconds * 1000;
  server.maxHeadersCount = maxHeadersCount;

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // A client that resets the connection mid-handshake must not crash the bridge.
    socket.on('error', () => socket.destroy());
    if (socket.destroyed) return;
    const refuse = (status: number, detail: string): void => {
      log({ event: 'refused', detail });
      if (socket.writable) {
        socket.write(
          `HTTP/1.1 ${status} ${statusText[status] ?? 'Error'}\r\nConnection: close\r\n\r\n`,
        );
      }
      socket.destroy();
    };
    // URL.parse returns null for a target the URL parser rejects, such as `//`, where the
    // constructor would throw out of this handler and take the whole bridge down.
    const url = URL.parse(request.url ?? '/', 'http://bridge');
    if (url === null) return refuse(400, 'request-target');
    if (url.pathname !== bridgePath) return refuse(404, 'path');
    if (!isWebSocketUpgrade(request)) return refuse(400, 'handshake');
    const protocols = (request.headers['sec-websocket-protocol'] ?? '').split(',');
    if (!protocols.map((name) => name.trim()).includes(sipProtocol)) {
      return refuse(400, 'protocol');
    }
    if (reserved >= config.maxCalls) return refuse(503, 'full');
    // The one place a slot and a visitor are let go: when the socket closes, whether it was
    // refused, dropped by the client, aborted by ws, or closed after a call.
    reserved += 1;
    let visitor: string | undefined;
    socket.once('close', () => {
      reserved -= 1;
      if (visitor !== undefined) visitors.delete(visitor);
    });

    void gate.admit(url.searchParams.get('token') ?? undefined).then((check) => {
      if (!check.ok) {
        return refuse(check.problem === 'busy' ? 503 : 401, `token ${check.problem}`);
      }
      if (check.visitor !== undefined && visitors.has(check.visitor)) {
        return refuse(429, 'visitor has a call');
      }
      // The browser may have given up while the token was checked.
      if (socket.destroyed) return;
      visitor = check.visitor;
      if (visitor !== undefined) visitors.add(visitor);
      wss.handleUpgrade(request, socket, head, (browser) => {
        sockets.add(browser);
        browser.once('close', () => sockets.delete(browser));
        // ADR 0042: the phone asks for a copy of the bridge's own leg, for its ladder diagram.
        connect(browser, config, log, url.searchParams.get('copy') === '1');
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

/**
 * True when a request is a WebSocket upgrade ws will accept (RFC 6455 section 4.2.1): a GET
 * with `Upgrade: websocket`, version 13, and a key that is 16 bytes in base64.
 */
function isWebSocketUpgrade(request: IncomingMessage): boolean {
  const key = request.headers['sec-websocket-key'] ?? '';
  return (
    request.method === 'GET' &&
    (request.headers.upgrade ?? '').toLowerCase() === 'websocket' &&
    request.headers['sec-websocket-version'] === '13' &&
    /^[A-Za-z0-9+/]{22}==$/.test(key) &&
    Buffer.from(key, 'base64').length === 16
  );
}

/** Joins one browser to its own Asterisk connection until either side closes. */
function connect(browser: WebSocket, config: BridgeConfig, log: BridgeLog, copies: boolean): void {
  const policy = new CallPolicy(config.extension, config.callback);
  const asterisk = new WebSocket(config.asteriskUrl, sipProtocol, {
    maxPayload: maxFrameBytes,
    handshakeTimeout: asteriskConnectSeconds * 1000,
  });
  const waiting: string[] = [];
  let refused = 0;
  // A fixed window, counted in step with each frame: it must not await anything, so SIP
  // frames stay in the order the browser sent them.
  let windowStart = Date.now();
  let framesInWindow = 0;
  log({ event: 'open' });

  const timers: NodeJS.Timeout[] = [];
  /** Set once the call has ended with no callback to wait for. */
  let closing: NodeJS.Timeout | undefined;
  /** Set once the bridge is done with the browser, whatever else it sends. */
  let ended = false;
  /** Set while the connection waits for the call return app's callback. */
  let callbackDue: NodeJS.Timeout | undefined;
  /**
   * Closes the connection a little after its call ends; it carries no second call, unless the
   * call return app's callback is due, which it then waits for.
   */
  const afterCall = (): void => {
    if (policy.state !== 'ended') {
      if (callbackDue === undefined) return;
      clearTimeout(callbackDue);
      callbackDue = undefined;
      log({ event: 'callback', detail: 'ringing' });
      return;
    }
    if (callbackDue !== undefined) return;
    const delay = policy.awaitingCallback;
    if (delay !== undefined) {
      // Asterisk's BYE can cross the browser's, after the grace time has started.
      clearTimeout(closing);
      closing = undefined;
      const seconds = delay + config.callback.answerWindowSeconds;
      callbackDue = setTimeout(() => end(1000, 'no callback'), seconds * 1000);
      log({ event: 'callback', detail: `due in ${delay} s` });
      return;
    }
    closing ??= setTimeout(() => end(1000, 'call ended'), config.callEndGraceSeconds * 1000);
  };
  const end = (code: number, detail: string): void => {
    ended = true;
    for (const timer of timers) clearTimeout(timer);
    clearTimeout(closing);
    if (callbackDue !== undefined) clearTimeout(callbackDue);
    if (browser.readyState === WebSocket.OPEN) {
      browser.close(code, detail);
      // A client that never answers the close would keep its call slot.
      const cut = setTimeout(() => browser.terminate(), closeWaitSeconds * 1000);
      browser.once('close', () => clearTimeout(cut));
    }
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
    if (ended) return;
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
    const copy = (what: BridgeCopy): void => {
      if (copies && browser.readyState === WebSocket.OPEN) browser.send(copyFrame(what));
    };
    if (!verdict.forward) {
      log({ event: 'blocked', detail: verdict.reason });
      copy(
        verdict.status === undefined
          ? { copy: 'refused' }
          : { copy: 'refused', status: verdict.status },
      );
      if (verdict.reply !== undefined) browser.send(verdict.reply);
      refused += 1;
      if (refused >= maxRefusedFrames) end(1008, 'too many refused frames');
      return;
    }
    if (asterisk.readyState === WebSocket.OPEN) asterisk.send(verdict.text);
    else waiting.push(verdict.text);
    copy({ copy: 'forwarded', text: verdict.text });
    afterCall();
  });
  asterisk.on('open', () => {
    for (const text of waiting.splice(0)) asterisk.send(text);
  });
  asterisk.on('message', (data: RawData, isBinary: boolean) => {
    if (isBinary) return;
    const text = data.toString();
    const verdict = policy.observe(text);
    if (!verdict.forward) {
      log({ event: 'blocked', detail: verdict.reason });
      if (verdict.reply !== undefined && asterisk.readyState === WebSocket.OPEN) {
        asterisk.send(verdict.reply);
      }
      return;
    }
    if (browser.readyState === WebSocket.OPEN) browser.send(text);
    afterCall();
  });
  asterisk.on('error', () => end(1011, 'asterisk unreachable'));
  asterisk.on('close', () => end(1000, 'asterisk closed'));
  browser.on('error', () => end(1002, 'browser error'));
  browser.on('close', () => {
    end(1000, 'browser closed');
    log({ event: 'closed' });
  });
}
