# 0031. Relay browser audio through coturn locked to Asterisk

- Status: accepted
- Date: 2026-12-22

## Context

ADR 0004 sends the browser phone's audio through a TURN relay in the DMZ, because Asterisk has no public address. The relay is the second service the internet can reach, after the SIP bridge. An open TURN relay lets anyone send traffic anywhere through the host, so it must need credentials that only the site can issue, and relay to Asterisk alone.

## Decision

- The relay is the official coturn image, `coturn/coturn:4.19.2-alpine`, in `deploy/ivr/coturn`. It is on both compose networks. It listens on port 3478 over UDP and TCP (TCP for visitors whose network blocks UDP; the owner chose to keep it) only on the DMZ side, at the name `turn`, which only the DMZ network knows, so nothing on the private network can reach it. It opens relays only on the private side. Its entry point looks up Asterisk by its compose service name and finds which of its own addresses reaches it (`ip route get`), so no address is written down. It waits for Asterisk and restarts with it, in case Asterisk comes back on a new address. Asterisk doesn't depend on it, so neither waits on the other.
- `turn-config.sh` writes the config: the template, then the addresses, realm and secret, each checked first (IPv4 addresses, a host name, a secret of at least 32 printable characters without spaces, quotes, backslashes, `]` or `#`) and written with `printf`, so `&`, `|` and other punctuation pass through unchanged.
- Every peer is denied (`denied-peer-ip` over all of IPv4 and IPv6) except Asterisk (`allowed-peer-ip`). Multicast and TCP relays are refused. Even a STUN Binding needs credentials (`secure-stun`), and 401 challenges are limited to 10 a second per address (`unauthorized-ratelimit`), so the relay can't bounce them at a spoofed address. Every option is checked against coturn 4.19's `README.turnserver`; ones that are now the default are left out.
- coturn allows a peer's address, not its ports, so anyone with credentials can send UDP to any port on Asterisk's private address. These are everything that listens there, and why each is acceptable:
  - RTP, UDP 10000 to 10099: what a call needs. Packets without a call's DTLS-SRTP keys fail authentication, so a visitor can't speak into another visitor's call.
  - The HTTP server on 8088 for the bridge's WebSocket: TCP, which the relay can't carry to a peer (`no-tcp-relay`).
  - PJSIP's DNS resolver, UDP on every interface at a random port. res_pjsip always creates it at load, and pjproject binds it to every interface; no setting turns it off or moves it. It only takes answers that match a lookup in progress, and this config looks nothing up through PJSIP (addresses are IPs, and the bridge's name is resolved by the system when the file loads), so there is nothing to answer.
  - Nothing else. Asterisk's UDP SIP is on `127.0.0.1` (the DTMF echo leg). The SIPp tester's transport and endpoint are in `pjsip_tester.conf`, which the entry point writes only when `SIP_TEST_HOST` is set, as the test stack does, and then on a `sip-test` network that the relay isn't on. Production has no tester at all. Visitor-run tests from the site may turn it on later, on their own network, after their own review.
- `test_asterisk_listeners.py` lists every socket in Asterisk's network namespace (psutil, from the test-only `ivr-listeners` container) and fails on any that the private network can reach other than those three, so a module that opens a new listener fails CI.
- In M3 the security groups are the backstop: Asterisk's admits only RTP and the WebSocket from the DMZ host, and the DMZ host's outbound rules allow only those, which also closes the resolver's port.
- Credentials use the TURN REST API scheme (coturn's `use-auth-secret`). `POST /api/voice/token` returns them with the call token: the user name is `<expiry>:<visitor>`, where the visitor is the call token's `sub` (an HMAC, never the IP address), and the password is the Base64 HMAC-SHA1 of the name with `VOICE_TURN_SECRET`, which the site shares with coturn. They last 300 seconds: the call token's 60, plus the bridge's 190-second call limit, plus a margin. Nothing is stored. The site turns the phone off unless both secrets are set.
- Limits: two allocations per user (a call needs one, or two when the browser tries UDP and TCP), 40 in all, 256 kbit/s each, at most 300 seconds each, relay ports 49160 to 49199.
- The browser phone (M2d) uses relay-only ICE (`iceTransportPolicy: 'relay'`), so its audio never tries a direct path.
- Locally the relay is bound to 127.0.0.1 without TLS. M3 adds a DNS-only name (Cloudflare can't carry TURN), TLS on 5349, `external-ip` and the security group rules.
- `tests/sip/tests/test_turn.py` drives the running relay with aioice's TURN client (`TurnClientUdpProtocol`, `TurnClientTcpProtocol`) and credentials made as the site makes them. It checks that strangers, wrong secrets and expired credentials get 401 and that 401s are rate limited. It checks that the relay listens only on the DMZ side, over UDP and TCP, and relays only from the private side, that Asterisk is the only peer allowed (403 for the relay itself, other services, loopback, private ranges and the internet), and that SIP sent through the relay to Asterisk gets no answer. It also checks that TCP relays get 442 and a third allocation for one user gets 486. `test_turn_config.py` checks the config writer, including a secret with `&` and `|`, which the test stack's secret also holds.

## Consequences

- The relay can only carry audio between browsers and Asterisk, and only for someone who got a call token from the site in the last five minutes.
- The site, coturn and the tests each compute the same HMAC. A shared test vector in the TypeScript and Python unit tests keeps them in step.
- The image's `turnserver` binary carries the `NET_BIND_SERVICE` file capability, so the container keeps that one capability; without it the binary won't start.
- A TURN relay costs bandwidth: each call's audio passes through the DMZ host twice.
- The relay can still reach Asterisk's RTP ports, which it must. Every browser's audio arrives from coturn's one address, so `strictrtp`, which learns a stream's source from its first packets, can't tell visitors apart (RTP Bleed, CVE-2017-14099). DTLS-SRTP (`webrtc = yes`) is what keeps them apart; `strictrtp` is a bonus.
- The public version (M3) needs its own checks from outside: a DNS-only name, TLS, `external-ip`, and the security groups above.

## Alternatives considered

- A fixed TURN user and password in the page: anyone could copy it and use the relay.
- coturn's own user database: needs storage and clean-up, where an HMAC needs neither.
