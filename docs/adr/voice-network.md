# Voice network and security

## 0004 Asterisk is reached only through the DMZ

Asterisk is a constant target of SIP scanners and toll fraud, so it has no internet exposure. The browser phone reaches it by two paths, both ending in the DMZ:

- **Signaling:** SIP over WebSocket to a small bridge (ADR 0029), which forwards only to Asterisk.
- **Audio:** WebRTC through coturn (ADR 0031), which relays only to Asterisk.

Asterisk's network accepts only those two sources. Calls are limited per visitor, in number and to three minutes. There is no CAPTCHA.

## 0029 SIP bridge and one-time call tokens

Visitors have no account, and a SIP password in the page would be public. Instead the site signs a call token, and the bridge admits a connection only with one.

- **Token:** `POST /api/voice/token` returns an HS256 JWT good for 60 seconds, to same-site requests only, at most 5 a minute per visitor. Its `sub` is an HMAC of the visitor's IP address, never the address. The endpoint is not found unless `VOICE_ENABLED=true`.
- **Single use, failing closed:** the bridge remembers each admitted token until it expires. When full it refuses new tokens rather than forget old ones, and after a restart it refuses tokens signed before it started. The token is in the URL, so logs can hold it, but by then it is used.
- **Limits:** 3 calls at once, one per visitor, 190 seconds each (Asterisk stops at 180). A connection holds its slot until its socket closes. Slow, idle or flooding connections are dropped; volumetric floods are left to Cloudflare.
- **Nothing from the browser is trusted.** A frame is sanitized, must hold exactly one SIP message (`Content-Length` equal to the body's bytes), and may carry only allowlisted headers whose values pass a schema. The bridge then forwards a message rebuilt from the checked values, never the original text.
- **One call per connection:** one INVITE to the IVR and that call's own requests and responses. After the call ends, only its closing messages pass. A WebSocket is reliable, so a repeated request is refused, not forwarded.
- **Asterisk's `browser` endpoint has no password.** It matches only the bridge's address, which Asterisk looks up when it loads its config, so the bridge must start first. On separate hosts, `SIP_BRIDGE_HOST` names the DMZ host.

## 0031 TURN relay locked to Asterisk

coturn, from the official Alpine image, carries the browser's audio. An open relay would let anyone send traffic through the host, so it needs credentials that only the site issues, and it relays to Asterisk alone.

- **Credentials** come with the call token: coturn's shared-secret scheme (HMAC-SHA1 with `VOICE_TURN_SECRET`), good for 300 seconds, which covers the longest call. Nothing is stored. The phone is off unless both voice secrets are set. The site, coturn and the tests each compute the HMAC, and a shared test vector keeps them in step.
- **Peers:** every address is denied except Asterisk's. TCP relays and multicast are refused, even STUN needs credentials, and 401 answers are rate limited so they can't be bounced at a spoofed address. Each user gets two allocations.
- **Interfaces:** it listens only on the DMZ side, over UDP and TCP (for visitors whose network blocks UDP), and relays only from the private side. It finds the addresses at start, so none is written down, and restarts when Asterisk does.
- **The phone uses relay-only ICE**, so audio never tries a direct path.
- The container keeps the `NET_BIND_SERVICE` capability, without which the image's binary won't start.

coturn can limit a peer's address but not its ports, so a caller with credentials can send UDP to any port on Asterisk's private address. A test lists Asterisk's sockets and fails on any that network can reach other than these:

- RTP, which a call needs. DTLS-SRTP keeps callers apart. `strictrtp` can't, since all audio arrives from coturn's one address.
- The WebSocket port, which is TCP and so can't be relayed.
- PJSIP's DNS resolver, a random UDP port for IPv4 and another for IPv6, which can't be turned off. It accepts only answers to a lookup in progress, and this config makes none.

Asterisk's own UDP SIP is on loopback. The SIPp tester's endpoint exists only when `SIP_TEST_HOST` is set, on a network the relay isn't on. Visitors may run those tests from the site later, after a separate review.

**For M3:** a DNS-only name, TLS on 5349, `external-ip`, security groups that admit only RTP and the WebSocket from the DMZ host, and checks from outside.

## 0041 One definition for each voice setting

The issuer, limits and timeouts were written down again in the site, the bridge and the tests, and could drift apart.

- **Shared by several apps:** `config/voice.json`, a workspace package (`@portfolio/config`) read by the site's build, the bridge and the Python tests.
- **Token issuer and audience:** written out in `config/voice.json`. They are a security contract, so nothing else, such as a package's name, may change them.
- **Used by one service:** its own config. The IVR's scripts have one settings file and the dialplan has its `[globals]`; Asterisk and coturn keep their ports.
- **Tests read those same files.** Unit tests check that values which depend on each other agree, that every number is in a sensible range and that every setting is used. The SIP tests go up to each limit on the running stack, and then past it.

Environment variables are for secrets and what differs between hosts.

## 0042 The bridge's copy of its own leg

The phone's ladder diagram shows each call's SIP between the browser, the bridge and Asterisk. The browser sees only its own leg, so the bridge tells it what it did with each frame.

- **Asked for, not pushed:** the bridge sends copies only when the phone's WebSocket URL has `copy=1`. Other clients get plain SIP, as before.
- **What it sends:** for each frame it forwards, the exact text it sent to Asterisk; for each frame it refuses, a notice with the status code of its answer, if it sent one. Asterisk's messages already reach the browser unchanged, so they get no copy.
- **Nothing new leaves the DMZ.** The forwarded text is the bridge's rebuild of what the browser itself sent, and a refusal says only its status code, never the bridge's reason or error text. No address, header or timing from Asterisk's side is added.
- **Never mistaken for SIP:** a copy is a JSON text frame, which can't parse as a SIP message, so a SIP client that didn't ask drops it. The phone takes copies out before JsSIP sees the traffic.
- **Bounded:** at most one copy per frame the browser sends, so the frame limits that already apply to the browser cap the copies too, and a copy is about the size of the frame it answers.

## 0043 Asterisk's summary of its call to an app

Menu option 4 joins the caller to an app that runs in the same Asterisk, over loopback, so neither the browser nor the bridge sees that call's SIP. For the Flow tab's App lane, the IVR tells a browser caller what that call did.

- **What it sends:** a MESSAGE on the caller's own call, of type `application/x-ivr-app-leg`, before it dials (`event=invite`) and after (`event=answered` with the ring and talk times in milliseconds and who hung up, or `event=failed` with `DIALSTATUS`). Nothing else: no address, header, codec or SIP text of the app's leg.
- **Only fixed words and Asterisk's own numbers:** the body is built in the dialplan from constants, `DIALEDTIME_MS`, `ANSWEREDTIME_MS` and `DIALSTATUS`. Nothing the caller sends goes into it.
- **Browser callers only:** the `browser` endpoint gets it; SIPp's tester and other endpoints don't.
- **Bounded:** two messages per option 4 call, which the call limits already cap. The phone answers each with a 200 that the bridge forwards as an answer inside the call; the bridge still refuses any request of the browser's own other than INVITE, ACK, CANCEL and BYE.
- **The phone trusts only the shape:** it draws a step only from a MESSAGE of that type whose fields it knows (whole numbers, `ivr` or `app`, a word in capitals), and says in the details that the times come from Asterisk's summary.

## 0044 The call return app's callback

The call return app hangs up and calls the visitor back. The phone doesn't register and the bridge only ever carried calls from the browser, so this is the one call that comes in through the bridge.

- **On the same connection:** the bridge keeps the app's WebSocket open once Asterisk hangs up its call, and Asterisk sends the callback down the bridge's own connection to it. No browser registers, nothing else can address a browser, and the callback still goes through the relay and the bridge's limits, `maxCallSeconds` included, counted from the moment the connection opened.
- **Only the browser that asked:** with a call to the app, the bridge sends Asterisk a random `X-Callback-Id` and passes one INVITE from outside any dialog only if it brings that id back. A browser can't send the header, and a stale or reused connection gets nothing meant for another.
- **Once, and in time:** one callback per call to the app. The bridge holds the visitor's delay to the range in `config/voice.json` and closes the connection once the delay plus `answerWindowSeconds` has passed. An app's call that the browser ended or that failed gets no callback and no wait. During or after the callback, and on any other connection, it answers Asterisk's out-of-dialog requests itself (403, 481 or 486) and the browser never sees them.
- **The visitor decides:** the phone rings with Answer and Decline and lets go of the microphone while it waits. Answering asks for it again.
