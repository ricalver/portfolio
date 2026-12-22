# 0029. Admit browser calls with a one-time token at the bridge

- Status: accepted
- Date: 2026-12-21

## Context

ADR 0004 puts a WebSocket bridge in the DMZ as the only way from a browser to Asterisk. Visitors have no account, so a SIP password in the page would be public. The bridge needs a way to tell a visitor who came through the site from a script, and Asterisk needs to know which calls came through the bridge.

## Decision

- The site's `POST /api/voice/token` signs a JWT (HS256, with `jose`) that is good for 60 seconds, with the secret `VOICE_TOKEN_SECRET` that it shares with the bridge. Its `sub` is an HMAC of the visitor's IP address, never the address itself. It answers only same-site requests, at most 5 per visitor a minute (`rate-limiter-flexible`), and is not found unless `VOICE_ENABLED=true`. Production stays off until M3.
- The browser opens `wss://…/sip?token=…` with the `sip` subprotocol. The bridge checks the token before the WebSocket opens, and each token is single-use. The bridge remembers every token id it admits until that token could no longer pass anyway. When it's full, it refuses new tokens instead of forgetting old ones, and after a restart it refuses tokens signed before it started. It runs at most 3 calls at a time and one per visitor (`sub`), and it closes each call after 190 seconds. Asterisk's own limit is 180.
- Handshakes are refused with a short HTTP status and the socket is destroyed at once. A request that isn't a valid WebSocket upgrade is refused before its token is checked, so it never uses one up. A connection holds its call slot until its socket closes, whatever closed it, so failed handshakes can't fill the bridge. Node's header limits drop a slow or oversized handshake within about 5 seconds. A connection that sends no INVITE in 10 seconds, more than 50 frames in 10 seconds, 5 refused frames or a binary frame is closed. Volumetric floods are left to Cloudflare in front of the site.
- Nothing from the browser is trusted. Each frame is sanitized first: no control characters, no bare CR or LF, no folded or oversized headers. Then it must hold exactly one SIP message, with `Content-Length` equal to the body's size in bytes, so no second message can ride along. After that only an allowlist of headers may appear, each a set number of times and each value checked against its own zod schema, and a body must be SDP. The To tag is read only from the header's own parameters, never from inside the URI. A frame that passes every check is rebuilt from the checked values and forwarded, so Asterisk only ever gets what the bridge read.
- The bridge forwards only one INVITE to the IVR extension per connection, plus the ACK, CANCEL, BYE and re-INVITEs of that call and the browser's responses within it. Once the call ends (a BYE from either side, or Asterisk turning the INVITE down), only the ACK of a failure answer and the browser's answers pass, even with the same Call-ID, and the connection closes 5 seconds later. A WebSocket is reliable, so a browser never retransmits (RFC 3261 sections 17.1.1.2 and 17.1.2.2): the bridge forwards each request once and refuses a repeat. It answers anything else itself: 400 for a malformed message, 403 for another extension, 405 for another method, 486 for a second call and 481 for a request outside the call. Everything Asterisk sends is passed back unchanged.
- Asterisk's `browser` endpoint has no SIP password. It is matched only by the bridge's address (`identify_by = ip`, with `match` set to the bridge's compose service name), never by a From user. The tester endpoint keeps its digest password.

## Consequences

- No credential that lasts is ever in the browser. A leaked token opens one connection, for at most two minutes.
- The token is in the URL, so Caddy and Cloudflare logs can hold it. It expires in a minute and is already used by then.
- Asterisk looks up the bridge's address when it loads `pjsip.conf`, so the bridge starts first (`depends_on`). In M3, when they run on separate hosts, `SIP_BRIDGE_HOST` names the DMZ host.
- The bridge has its own copy of the token claims. Both copies are tested, and `tests/sip` signs tokens the same way to call through the real stack.
