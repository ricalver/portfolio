# 0031. Relay browser audio through coturn locked to Asterisk

- Status: accepted
- Date: 2026-12-22

## Context

ADR 0004 sends the browser phone's audio through a TURN relay in the DMZ, because Asterisk has no public address. The relay is the second service the internet can reach, after the SIP bridge. An open TURN relay lets anyone send traffic anywhere through the host, so it must need credentials that only the site can issue, and relay to Asterisk alone.

## Decision

- The relay is the official coturn image, `coturn/coturn:4.19.2-alpine`, in `deploy/ivr/coturn`. It is on both compose networks: browsers reach port 3478 (UDP and TCP) on the DMZ side, and it opens relays on the private side. Its entry point looks up Asterisk by its compose service name and finds which of its own addresses reaches it (`ip route get`), so no address is written down. It restarts with Asterisk, in case Asterisk comes back on a new address.
- Every peer is denied (`denied-peer-ip` over all of IPv4 and IPv6) except Asterisk (`allowed-peer-ip`). Multicast and TCP relays are refused. Even a STUN Binding needs credentials (`secure-stun`), and the server doesn't name its version.
- Credentials use the TURN REST API scheme (coturn's `use-auth-secret`). `POST /api/voice/token` returns them with the call token: the user name is `<expiry>:<visitor>`, where the visitor is the call token's `sub` (an HMAC, never the IP address), and the password is the Base64 HMAC-SHA1 of the name with `VOICE_TURN_SECRET`, which the site shares with coturn. They last 300 seconds: the call token's 60, plus the bridge's 190-second call limit, plus a margin. Nothing is stored. The site turns the phone off unless both secrets are set.
- Limits: two allocations per user (a call needs one, or two when the browser tries UDP and TCP), 40 in all, 256 kbit/s each, at most 300 seconds each, relay ports 49160 to 49199.
- The browser phone (M2d) uses relay-only ICE (`iceTransportPolicy: 'relay'`), so its audio never tries a direct path.
- Locally the relay is bound to 127.0.0.1 without TLS. M3 adds a DNS-only name (Cloudflare can't carry TURN), TLS on 5349, `external-ip` and the security group rules.
- `tests/sip/tests/test_turn.py` makes credentials as the site does and checks, against the running relay, that strangers, wrong secrets and expired credentials get 401, that Asterisk is the only peer allowed (403 for the relay itself, other services, loopback, private ranges and the internet), that TCP relays get 442, and that a third allocation for one user gets 486. The STUN messages come from aioice's codec.

## Consequences

- The relay can only carry audio between browsers and Asterisk, and only for someone who got a call token from the site in the last five minutes.
- The site, coturn and the tests each compute the same HMAC. A shared test vector in the TypeScript and Python unit tests keeps them in step.
- The image's `turnserver` binary carries the `NET_BIND_SERVICE` file capability, so the container keeps that one capability; without it the binary won't start.
- A TURN relay costs bandwidth: each call's audio passes through the DMZ host twice.

## Alternatives considered

- A fixed TURN user and password in the page: anyone could copy it and use the relay.
- coturn's own user database: needs storage and clean-up, where an HMAC needs neither.
