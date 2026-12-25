# IVR services

The containers that run the sample IVR (M2). Asterisk sits on the private Docker network, so nothing outside the stack can reach it. Piper and Vosk sit on a `speech` network that only Asterisk joins. Browser calls come in through the SIP bridge ([apps/sip-bridge](../../apps/sip-bridge/)) and their audio through coturn, the two services on both networks ([ADR 0004](../../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0026](../../docs/adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)). The IVR app they run, its dialplan and prompts, is in [apps/ivr](../../apps/ivr/).

- `asterisk/`: Asterisk 22 LTS on Ubuntu 26.04. `config/` holds the service configs (modules, PJSIP, RTP, logging), and `docker-entrypoint.sh` fills in the SIP passwords, limits SIP to the container's own network, and lets the `browser` endpoint match only the bridge's address (`SIP_BRIDGE_HOST`, default `sip-bridge`). The image also copies in `apps/ivr` (compose names it the `ivr-app` build context). Its `test` stage adds pytest, uv and SIPp to the deployed image, and every IVR test runs there (`pnpm ivr:test`); a plain build stops at `runtime`. Test calls are recorded into `tests/telephony/recordings/` only when `compose.test.yaml` sets `IVR_RECORDINGS`.
- The DTMF echo app runs in the same Asterisk as the IVR: one instance. Option 4 dials the `ivr-bridge` endpoint at `127.0.0.1`, and the call comes back in over loopback, where only that endpoint matches. The ACL lets the private network and `127.0.0.1` send SIP.
- `piper/`: Piper text to speech, with its voice built into the image.
- `vosk/`: Vosk speech recognition ([ADR 0035](../../docs/adr/0035-hear-menu-choices-with-vosk.md)), the project's own WebSocket server with the small English model built into the image. It takes about 155 MB of memory, and 175 MB with three callers speaking at once.
- `call-mailer/`: emails each browser call's recording to the owner ([ADR 0037](../../docs/adr/0037-email-recordings-of-browser-calls-to-the-owner.md)); the app and its settings are in [apps/ivr/call_apps/call_mailer](../../apps/ivr/call_apps/call_mailer/). It and Asterisk share the `call-recordings` volume through a group with id 2000 in both images. Locally it sends to Mailpit, <http://localhost:8025>.
- `coturn/`: the TURN relay for browser audio ([ADR 0031](../../docs/adr/0031-relay-browser-audio-through-coturn-locked-to-asterisk.md)), the official coturn image with `turnserver.conf.template`. Its entry point finds Asterisk by its service name and lets the relay reach that one address, and listens only on the DMZ side. `turn-config.sh` checks each value and appends it to the template. It takes only credentials the site made with the shared `TURN_SECRET`, and is bound to `127.0.0.1:3478` locally.
- Asterisk listens for UDP SIP only on `127.0.0.1`. The SIPp tester's transport and endpoint (`config/pjsip_tester.conf.template`) exist only when `SIP_TEST_HOST` is set, as the test stack does, and then listen on the `sip-test` network. The relay can reach every port on Asterisk's private address, so only RTP, the bridge's WebSocket and PJSIP's DNS resolver listen there; `test_asterisk_listeners.py` lists them and fails on anything else.

## Run it

```sh
pnpm ivr:up         # the SIP bridge, Asterisk, Piper, Vosk, coturn and tcpdump, with test settings
pnpm ivr:logs       # follow the IVR's log; each step writes an "IVR ..." line
pnpm ivr:test:sip   # call every IVR branch with SIPp and through the bridge, and check the relay
pnpm ivr:down
```

The first `ivr:up` builds six images and downloads the Piper voice and the Vosk model, which takes a few minutes. Docker picks the private network's addresses; nothing in the stack depends on a fixed IP.

## Environment variables

Each container's `docker-entrypoint.sh` reads these when it starts. Compose sets them; unset passwords and secrets are random.

| Variable              | Used by  | What it does                                                                                                |
| --------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `SIP_BRIDGE_HOST`     | asterisk | Host name of the SIP bridge, the only address the `browser` endpoint takes calls from; default `sip-bridge` |
| `SIP_TESTER_PASSWORD` | asterisk | Password of the `tester` endpoint (SIPp); required when `SIP_TEST_HOST` is set                              |
| `SIP_ALLOWED_NET`     | asterisk | Networks allowed to send SIP besides loopback; defaults to the container's own networks                     |
| `SIP_TEST_HOST`       | asterisk | Turns on the SIPp tester and names the address its UDP transport listens on; unset means no tester          |
| `PIPER_URL`           | asterisk | Piper's HTTP address, read by `tts.py`                                                                      |
| `VOSK_URL`            | asterisk | Vosk's WebSocket address, read by `listen.py`; default `ws://vosk:2700`                                     |
| `IVR_NOTICE_LOG`      | asterisk | Extra log file for the notices the tests read (test stack only)                                             |
| `IVR_RECORDINGS`      | asterisk | Folder for test call recordings (test stack only)                                                           |
| `IVR_CALL_RECORDINGS` | asterisk | Folder browser calls are recorded into for the call mailer; unset means they aren't recorded                |
| `TURN_SECRET`         | coturn   | Secret the site signs TURN credentials with (`VOICE_TURN_SECRET` in compose), at least 32 bytes             |
| `TURN_REALM`          | coturn   | Realm the relay names in its challenges; default `rcalvert.dev`                                             |
| `TURN_PEER_HOST`      | coturn   | Host name of the one peer the relay may reach; default `asterisk`                                           |
| `TURN_LISTEN_HOST`    | coturn   | Host name of the side browsers reach, where the relay listens; default `turn`, the DMZ network's alias      |

See the `asterisk-dialplan` skill in `.claude/skills/` before changing anything here.
