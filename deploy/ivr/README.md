# IVR services

The containers that run the sample IVR (M2). Both sit on the private Docker network only, so nothing outside the stack can reach Asterisk. Browser calls come in through the SIP bridge ([apps/sip-bridge](../../apps/sip-bridge/)), the one service on both networks ([ADR 0004](../../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0026](../../docs/adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)). The IVR app they run, its dialplan and prompts, is in [apps/ivr](../../apps/ivr/).

- `asterisk/`: Asterisk 22 LTS on Ubuntu 26.04. `config/` holds the service configs (modules, PJSIP, RTP, logging), and `docker-entrypoint.sh` fills in the tester's SIP password, limits SIP to the container's own network, and lets the `browser` endpoint match only the bridge's address (`SIP_BRIDGE_HOST`, default `sip-bridge`). The image also copies in `apps/ivr` (compose names it the `ivr-app` build context). Its `test` stage adds pytest, uv and SIPp to the deployed image, and every IVR test runs there (`pnpm ivr:test`); a plain build stops at `runtime`. Test calls are recorded into `tests/sip/recordings/` only when `compose.test.yaml` sets `IVR_RECORDINGS`.
- `piper/`: Piper text to speech, with its voice built into the image.
- `coturn/`: the TURN relay locked to Asterisk (coming in M2c).

## Run it

```sh
pnpm ivr:up         # the bridge, Asterisk and Piper with the test settings (compose.test.yaml)
pnpm ivr:logs       # follow the IVR's log; each step writes an "IVR ..." line
pnpm ivr:test:sip   # call every IVR branch with SIPp, and through the bridge
pnpm ivr:down
```

The first `ivr:up` builds three images and downloads the Piper voice, which takes a few minutes. Docker picks the private network's addresses; nothing in the stack depends on a fixed IP.

See the `asterisk-dialplan` skill in `.claude/skills/` before changing anything here.
