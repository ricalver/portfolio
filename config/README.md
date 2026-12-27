# Voice settings

`voice.json` holds the voice settings that more than one part of the project uses, each defined once. The site's build and the SIP bridge read it through `voice.ts`, as the workspace package `@portfolio/config`, and the Python tests through `telephony_harness.config`, so a test always expects what the apps use.

| Setting                          | What it is                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `token.issuer`, `token.audience` | The `iss` and `aud` of call tokens; the site and the bridge must agree, so deploy them together after a change                                |
| `token.lifetimeSeconds`          | How long a call token may wait before the browser uses it                                                                                     |
| `token.maxAgeSeconds`            | The oldest token the bridge accepts, whatever its `exp` says                                                                                  |
| `token.maxRemembered`            | Used token ids the bridge remembers at once; past it, new tokens are refused, not forgotten                                                   |
| `token.minSecretBytes`           | The shortest signing secret accepted: HS256 wants 256 bits                                                                                    |
| `token.maxPerVisitor`            | Tokens the site gives one visitor per `visitorWindowSeconds`                                                                                  |
| `bridge.port`, `path`            | Where browsers connect                                                                                                                        |
| `bridge.asteriskUrl`             | Asterisk's SIP WebSocket, as the bridge reaches it on the private network; `ASTERISK_WS_URL` overrides it where the two run on separate hosts |
| `bridge.extension`               | The only extension a browser may call                                                                                                         |
| `bridge.maxCalls`                | Calls at once                                                                                                                                 |
| `bridge.maxCallSeconds`          | Longest call; a little over the dialplan's `MAX_CALL_SECONDS`, so Asterisk normally hangs up first                                            |
| `bridge.inviteWaitSeconds`       | How long a connection may go without an INVITE                                                                                                |
| `bridge.callEndGraceSeconds`     | How long a connection stays open after its call, for the last ACK or 200                                                                      |
| `bridge.maxFrameBytes`           | Largest frame accepted from either side; a WebRTC offer is under 10 KB                                                                        |
| `bridge.maxFramesPerWindow`      | Frames a browser may send per `frameWindowSeconds`; a call needs about 5                                                                      |
| `bridge.maxRefusedFrames`        | Refused frames after which the bridge gives up on a connection                                                                                |
| `bridge.handshakeSeconds`        | Time to send the HTTP request that opens a WebSocket                                                                                          |
| `bridge.maxHandshakeHeaderBytes` | Largest head of that request                                                                                                                  |
| `bridge.asteriskConnectSeconds`  | How long the bridge waits for Asterisk's WebSocket                                                                                            |
| `callback.extension`             | The call return app's extension, which browsers may also call (ADR 0044)                                                                      |
| `callback.*DelaySeconds`         | The delay a visitor picks before the callback: the bridge clamps it to the range, and the phone starts on the default                         |
| `callback.answerWindowSeconds`   | How long past the delay the bridge waits for the callback before it closes the connection                                                     |
| `turn.credentialSeconds`         | How long TURN credentials last: a token's lifetime plus the longest call, plus a margin; coturn's `max-allocate-lifetime` agrees              |
| `phone.historyMinutes`           | How long a call stays in the browser phone's recent calls after it ends, at most; the list also ends with the browser session                 |

`tests/telephony/ivr/test_config.py` holds the range each number must be in and how the values depend on each other; a new number needs a range there. The `test_limits.py` files check the limits on the running stack.

What only one service uses stays with it: `apps/ivr/ivr_agi/ivr.ini` for the IVR, and Asterisk's and coturn's own config files in `deploy/ivr/` for their ports.
