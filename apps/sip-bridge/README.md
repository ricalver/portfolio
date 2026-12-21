# SIP bridge

WebSocket bridge from the browser phone to Asterisk ([ADR 0004](../../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0029](../../docs/adr/0029-admit-browser-calls-with-a-one-time-token-at-the-bridge.md)). It sits in the DMZ, the only service on both the `dmz` and `private` networks besides coturn (M2c).

A browser connects to `/sip?token=<call token>` with the `sip` subprotocol (RFC 7118). The token comes from the site's `POST /api/voice/token`. With a good token the bridge opens its own WebSocket to Asterisk and passes SIP both ways. Every frame from the browser is sanitized, must hold exactly one message (its `Content-Length` matches the body), and has its headers checked against a schema before the rules below apply (`src/sip.ts`). Asterisk gets each passing frame unchanged.

| Rule                                                | What the browser gets otherwise                 |
| --------------------------------------------------- | ----------------------------------------------- |
| A token, signed by the site                         | HTTP 401 before the WebSocket opens             |
| Each token used once, and not from before a restart | HTTP 401                                        |
| At most `BRIDGE_MAX_CALLS`                          | HTTP 503                                        |
| One call per visitor at a time                      | HTTP 429                                        |
| A well-formed message, one per frame                | SIP 400                                         |
| One call, to the IVR only                           | SIP 403 (other extension), 486 (second call)    |
| INVITE, ACK, CANCEL, BYE                            | SIP 405 (other methods), 481 (outside the call) |
| An INVITE within `BRIDGE_INVITE_WAIT_SECONDS`       | The WebSocket closes                            |
| At most 50 frames in 10 s, 5 refused, no binary     | The WebSocket closes                            |
| `BRIDGE_MAX_CALL_SECONDS`                           | The WebSocket closes                            |

A handshake that is refused gets its HTTP status and the socket is closed at once; one that's sent too slowly is dropped after about 5 seconds.

Audio doesn't pass through the bridge. It goes through the TURN relay (M2c).

## Settings

| Variable                  | Default                 | What it is                                                                                 |
| ------------------------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `VOICE_TOKEN_SECRET`      | random                  | The secret the site signs call tokens with, at least 32 bytes. Unset means no token works. |
| `ASTERISK_WS_URL`         | `ws://asterisk:8088/ws` | Asterisk's SIP WebSocket on the private network.                                           |
| `IVR_EXTENSION`           | `ivr`                   | The only extension a browser may call.                                                     |
| `BRIDGE_PORT`             | `8080`                  | The port browsers connect to. `GET /healthz` answers on it too.                            |
| `BRIDGE_MAX_CALLS`        | `3`                     | Calls at once. Each connection counts from the moment its token is checked.                |
| `BRIDGE_MAX_CALL_SECONDS` | `190`                   | Longest call. A little over the dialplan's 180, so Asterisk normally hangs up first.       |

The site reads `VOICE_ENABLED` (`true` turns the token endpoint on), `VOICE_TOKEN_SECRET` (the same value) and `VOICE_BRIDGE_URL` (the address it gives the browser, `ws://localhost:8081/sip` by default).

## Run and test

```sh
pnpm --filter @portfolio/sip-bridge test   # unit tests, with a fake Asterisk
pnpm ivr:up                                # the bridge, Asterisk and Piper, test settings
pnpm ivr:test:sip                          # SIP calls, including tests/sip/tests/test_bridge.py
```

Node runs the TypeScript in `src/` as it is (type stripping), so there is no build step. The image is `apps/sip-bridge/Dockerfile`, built from the repo root. Locally the bridge listens on `127.0.0.1:8081`.

The bridge logs one JSON line per connection event (`open`, `refused`, `blocked`, `closed`) and never logs a token or a SIP message.
