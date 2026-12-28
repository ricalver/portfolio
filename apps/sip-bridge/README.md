# SIP bridge

WebSocket bridge from the browser phone to Asterisk ([ADR 0004](../../docs/adr/voice-network.md#0004-asterisk-is-reached-only-through-the-dmz), [ADR 0029](../../docs/adr/voice-network.md#0029-sip-bridge-and-one-time-call-tokens)). It sits in the DMZ, the only service on both the `dmz` and `private` networks besides coturn ([ADR 0031](../../docs/adr/voice-network.md#0031-turn-relay-locked-to-asterisk)).

A browser connects to `/sip?token=<call token>` with the `sip` subprotocol (RFC 7118). The token comes from the site's `POST /api/voice/token`. With a good token the bridge opens its own WebSocket to Asterisk and passes SIP both ways. Every frame from the browser is sanitized, must hold exactly one message (its `Content-Length` matches the body), and may carry only the headers in the allowlist below, each as often as it says and each value checked against its own schema (`headerSchemas` in `src/sip.ts`). A body must be SDP. Asterisk gets each passing frame rebuilt from what was checked, with standard header names, never the browser's own text.

With `copy=1` in the URL as well, the bridge also tells the browser what it did with each frame (ADR 0042), for the phone's ladder diagram: a JSON text frame `{"copy":"forwarded","text":"…"}` with the exact text it sent to Asterisk, or `{"copy":"refused","status":403}` for a frame it refused (no `status` when it sent no answer). It comes just before the bridge's own answer, if any. Without `copy=1` the bridge sends SIP only.

| Rule                                                | What the browser gets otherwise                            |
| --------------------------------------------------- | ---------------------------------------------------------- |
| A token, signed by the site                         | HTTP 401 before the WebSocket opens                        |
| Each token used once, and not from before a restart | HTTP 401                                                   |
| At most `BRIDGE_MAX_CALLS`                          | HTTP 503                                                   |
| One call per visitor at a time                      | HTTP 429                                                   |
| A well-formed message, one per frame                | SIP 400                                                    |
| A known header, with a valid value                  | SIP 400                                                    |
| One call, to the IVR or the call return app         | SIP 403 (other extension), 486 (second call)               |
| No new request once the call has ended, but its ACK | SIP 403                                                    |
| Each request once: a WebSocket never retransmits    | SIP 400                                                    |
| INVITE, ACK, CANCEL, BYE                            | SIP 405 (other methods), 481 (outside the call)            |
| An INVITE within `BRIDGE_INVITE_WAIT_SECONDS`       | The WebSocket closes                                       |
| At most 50 frames in 10 s, 5 refused, no binary     | The WebSocket closes                                       |
| `BRIDGE_MAX_CALL_SECONDS`                           | The WebSocket closes                                       |
| The call ends (a BYE, or Asterisk turns it down)    | The WebSocket closes after `BRIDGE_CALL_END_GRACE_SECONDS` |
| The call return app's callback within its window    | The WebSocket closes (`no callback`)                       |

A handshake that is refused gets its HTTP status and the socket is closed at once; one that's sent too slowly is dropped after about 5 seconds. A request that isn't a valid WebSocket upgrade (method, `Upgrade`, version 13, a 16-byte key) is refused with 400 before its token is checked, so it never uses one up. A connection holds its call slot until its socket closes, however it closes, so failed handshakes can't fill the bridge.

| Header                                 | Times (request / response) | Value                                                        |
| -------------------------------------- | -------------------------- | ------------------------------------------------------------ |
| `Via`                                  | 1-5 / 1-5                  | `SIP/2.0/<WS, WSS, UDP, TCP or TLS> host[:port]` and params  |
| `Max-Forwards`                         | 1 / 0                      | 0-255                                                        |
| `From`, `To`                           | 1 / 1                      | `["name"] <sip:…>` and params; the tag is read after the `>` |
| `Call-ID`                              | 1 / 1                      | RFC 3261 `word` characters, at most one `@`                  |
| `CSeq`                                 | 1 / 1                      | a number under 2^31 and the method                           |
| `Content-Length`                       | 1 / 1                      | the body's size in bytes                                     |
| `Contact`                              | 0-1                        | like `From`                                                  |
| `Content-Type`                         | 0-1, needed with a body    | `application/sdp`                                            |
| `Accept`                               | 0-1                        | `application/sdp` first, then media types                    |
| `Allow`                                | 0-1                        | uppercase methods                                            |
| `Allow-Events`, `Require`, `Supported` | 0-1                        | option tags                                                  |
| `Session-Expires`                      | 0-1                        | seconds, optional `refresher=uac` or `uas`                   |
| `Min-SE`                               | 0-1                        | seconds                                                      |
| `Reason`, `User-Agent`                 | 0-1                        | printable ASCII, at most 256 characters                      |
| `X-Test-Id`                            | 0-1                        | a token, so the tests can find their calls in the IVR log    |
| `X-Callback-Delay`                     | 0-1                        | up to 3 digits; the bridge sends its own clamped value       |

Any other header gets SIP 400. A new header JsSIP needs is added here and in `headerSchemas`, with a test.

A call to the call return app (ADR 0044) asks for one callback. The bridge sends Asterisk the delay, held to `callback.minDelaySeconds` to `maxDelaySeconds` in `config/voice.json`, and a random `X-Callback-Id`, and, once Asterisk hangs up that call, keeps the connection open for the delay plus `callback.answerWindowSeconds`. A call that the browser ended, cancelled or had refused gets no callback, so its connection closes like any other. Asterisk may then send one INVITE with that id. Any other request from Asterisk outside the connection's calls is answered by the bridge (403, 481 or 486) and never reaches the browser.

Audio doesn't pass through the bridge. It goes through the TURN relay (`deploy/ivr/coturn`).

## Settings

| Variable                        | Default                 | What it is                                                                                 |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `VOICE_TOKEN_SECRET`            | random                  | The secret the site signs call tokens with, at least 32 bytes. Unset means no token works. |
| `ASTERISK_WS_URL`               | `ws://asterisk:8088/ws` | Asterisk's SIP WebSocket on the private network.                                           |
| `IVR_EXTENSION`                 | `ivr`                   | The only extension a browser may call.                                                     |
| `BRIDGE_PORT`                   | `8080`                  | The port browsers connect to. `GET /healthz` answers on it too.                            |
| `BRIDGE_MAX_CALLS`              | `3`                     | Calls at once. Each connection counts from the moment its token is checked.                |
| `BRIDGE_MAX_CALL_SECONDS`       | `190`                   | Longest call. A little over the dialplan's 180, so Asterisk normally hangs up first.       |
| `BRIDGE_INVITE_WAIT_SECONDS`    | `10`                    | How long a new connection may go without an INVITE.                                        |
| `BRIDGE_CALL_END_GRACE_SECONDS` | `5`                     | How long a connection stays open after its call ends, for the last ACK or 200.             |

The site reads `VOICE_ENABLED` (`true` turns the token endpoint on), `VOICE_TOKEN_SECRET` (the same value), `VOICE_BRIDGE_URL` (the address it gives the browser, `ws://localhost:8081/sip` by default), `VOICE_TURN_SECRET` (shared with coturn, at least 32 bytes; without it the endpoint stays off) and `VOICE_TURN_URLS` (the relay's comma-separated `turn:` addresses, `turn:127.0.0.1:3478` over UDP and TCP by default).

## Run and test

```sh
pnpm --filter @portfolio/telephony-tests test   # unit tests, with a fake Asterisk
pnpm ivr:up                                     # the bridge, Asterisk and Piper, test settings
pnpm ivr:test:sip                               # SIP calls, including tests/telephony/bridge/test_bridge.py
```

Node runs the TypeScript in `src/` as it is (type stripping), so there is no build step. The image is `apps/sip-bridge/Dockerfile`, built from the repo root. Locally the bridge listens on `127.0.0.1:8081`.

The bridge logs one JSON line per connection event (`open`, `refused`, `blocked`, `closed`) and never logs a token or a SIP message.
