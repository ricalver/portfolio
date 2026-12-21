# IVR services

The containers that run the sample IVR (M2). They all sit on the private Docker network only, so nothing outside the stack can reach Asterisk. Browser calls come in through the SIP bridge ([apps/sip-bridge](../../apps/sip-bridge/)), the one service on both networks ([ADR 0004](../../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0026](../../docs/adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)). The IVR app they run, its dialplan and prompts, is in [apps/ivr](../../apps/ivr/).

- `asterisk/`: Asterisk 22 LTS on Ubuntu 26.04. `config/` holds the service configs (modules, PJSIP, RTP, logging), and `docker-entrypoint.sh` fills in the SIP passwords, limits SIP to the container's own network, and lets the `browser` endpoint match only the bridge's address (`SIP_BRIDGE_HOST`, default `sip-bridge`). The image also copies in `apps/ivr` (compose names it the `ivr-app` build context). Its `test` stage adds pytest, uv and SIPp to the deployed image, and every IVR test runs there (`pnpm ivr:test`); a plain build stops at `runtime`. Test calls are recorded into `tests/sip/recordings/` only when `compose.test.yaml` sets `IVR_RECORDINGS`.
- The DTMF echo app (`dtmf-echo` in `compose.yaml`) is a second container from the same Asterisk image. The IVR's option 4 dials it over the private network and signs in as `ivr-bridge`; no other endpoint reaches it.
- `piper/`: Piper text to speech, with its voice built into the image.
- `coturn/`: the TURN relay locked to Asterisk (coming in M2c).

## Run it

```sh
pnpm ivr:up         # the SIP bridge, Asterisk, the DTMF echo app, Piper and tcpdump, with test settings
pnpm ivr:logs       # follow the IVR's log; each step writes an "IVR ..." line
pnpm ivr:test:sip   # call every IVR branch with SIPp, and through the bridge
pnpm ivr:down
```

The first `ivr:up` builds three images and downloads the Piper voice, which takes a few minutes. Docker picks the private network's addresses; nothing in the stack depends on a fixed IP.

## Environment variables

`docker-entrypoint.sh` reads these when Asterisk starts. Compose sets them; unset passwords are random.

| Variable              | Used by             | What it does                                                                                                |
| --------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `SIP_BRIDGE_HOST`     | asterisk            | Host name of the SIP bridge, the only address the `browser` endpoint takes calls from; default `sip-bridge` |
| `SIP_TESTER_PASSWORD` | asterisk            | Password of the `tester` endpoint (SIPp)                                                                    |
| `SIP_BRIDGE_PASSWORD` | asterisk, dtmf-echo | Password of the `ivr-bridge` leg. Both containers need the same one; random, option 4 can't connect         |
| `DTMF_ECHO_HOST`      | asterisk            | Host name the IVR dials for option 4; defaults to the compose service name `dtmf-echo`                      |
| `SIP_ALLOWED_NET`     | asterisk, dtmf-echo | Networks allowed to send SIP; defaults to the container's own networks                                      |
| `PIPER_URL`           | asterisk, dtmf-echo | Piper's HTTP address, read by `tts.py`                                                                      |
| `IVR_NOTICE_LOG`      | asterisk, dtmf-echo | Extra log file for the notices the tests read (test stack only)                                             |
| `IVR_RECORDINGS`      | asterisk            | Folder for test call recordings (test stack only)                                                           |

With plain `docker compose up`, set `SIP_BRIDGE_PASSWORD` to any value first, or option 4 says the app isn't available.

See the `asterisk-dialplan` skill in `.claude/skills/` before changing anything here.
