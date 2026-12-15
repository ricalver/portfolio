# 0004. Reach Asterisk only through a DMZ SIP bridge and a locked coturn

- Status: accepted
- Date: 2026-12-15

## Context

Visitors place real WebRTC calls from the browser to an Asterisk IVR. Asterisk is a frequent target of SIP scanners and toll-fraud bots, so it must have no internet exposure. Signaling (SIP over WebSocket) and media (SRTP over UDP) need separate paths.

## Decision

- **Signaling:** the browser opens its SIP WebSocket to `/sip` on the site. A small Node service in the DMZ compose stack validates a short-lived token from the site's API, then forwards the connection to exactly one destination, Asterisk's PJSIP WebSocket. It rejects anything that is not a call to the IVR extension.
- **Media:** coturn on the DMZ host relays audio, with `allowed-peer-ip` set to Asterisk's private address and every other range denied.
- **Network:** the private host's security group accepts SIP-over-WS and RTP only from the DMZ host's security group.
- **Abuse limits:** calls are rate-limited per IP, capped at about three minutes, and limited to a few at once. No CAPTCHA on calls.

## Consequences

- The browser can only ever reach Asterisk, and Asterisk cannot be reached from the internet. A security test in M3 proves both.
- The bridge is a small, testable piece of code rather than a full SBC.
- coturn becomes a second public service to harden and test (no open relay).

## Alternatives considered

- Full media bridge (terminate WebRTC in Node and place a fresh SIP call): stronger isolation, much more code. Revisit only if the TURN relay falls short.
- Kamailio as an SBC: a realistic production pattern and a future option, but heavy for M2 and M3.
- Exposing Asterisk directly with fail2ban: simplest, and exactly what this design exists to avoid.
