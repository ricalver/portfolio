# 0029. Admit browser calls with a one-time token at the bridge

- Status: accepted
- Date: 2026-12-21

## Context

ADR 0004 puts a WebSocket bridge in the DMZ as the only way from a browser to Asterisk. Visitors have no account, so a SIP password in the page would be public. The bridge needs a way to tell a visitor who came through the site from a script, and Asterisk needs to know which calls came through the bridge.

## Decision

- The site's `POST /api/voice/token` signs a JWT (HS256, with `jose`) that is good for 60 seconds, with the secret `VOICE_TOKEN_SECRET` that it shares with the bridge. It answers only same-site requests, at most 5 per visitor a minute (`rate-limiter-flexible`), and is not found unless `VOICE_ENABLED=true`. Production stays off until M3.
- The browser opens `wss://…/sip?token=…` with the `sip` subprotocol. The bridge checks the token before the WebSocket opens and admits each token id once. It runs at most 3 calls at a time and closes each after 190 seconds. Asterisk's own limit is 180.
- The bridge forwards only one INVITE to the IVR extension per connection, plus the ACK, CANCEL, BYE and re-INVITEs of that call. It answers anything else itself: 403 for another extension, 405 for another method, 486 for a second call and 481 for a request outside the call. Everything Asterisk sends is passed back unchanged.
- Asterisk's `browser` endpoint has no SIP password. It is matched only by the bridge's address (`identify_by = ip`, with `match` set to the bridge's compose service name), never by a From user. The tester endpoint keeps its digest password.

## Consequences

- No credential that lasts is ever in the browser. A leaked token opens one connection, for at most two minutes.
- The token is in the URL, so Caddy and Cloudflare logs can hold it. It expires in a minute and is already used by then.
- Asterisk looks up the bridge's address when it loads `pjsip.conf`, so the bridge starts first (`depends_on`). In M3, when they run on separate hosts, `SIP_BRIDGE_HOST` names the DMZ host.
- The bridge has its own copy of the token claims. Both copies are tested, and `tests/sip` signs tokens the same way to call through the real stack.
