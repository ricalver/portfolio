# IVR services

The sample IVR that the browser phone calls (M2). Both containers run on the private Docker network only, so nothing outside the stack can reach Asterisk ([ADR 0004](../../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0026](../../docs/adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)).

- `asterisk/`: Asterisk 22 LTS on Ubuntu 26.04. `config/` holds the service configs, and `docker-entrypoint.sh` fills in the SIP passwords. The IVR app itself (dialplan, prompts, `agi/tts.py`) is in [apps/ivr](../../apps/ivr/).
- `piper/`: Piper text to speech, with its voice built into the image.
- `coturn/`: the TURN relay locked to Asterisk (coming in M2c).

## Run it

```sh
pnpm ivr:up       # Asterisk and Piper with the test passwords (compose.test.yaml)
pnpm ivr:logs     # follow the IVR's log; each step writes an "IVR ..." line
pnpm py:test:sip    # call every IVR branch with SIPp
pnpm ivr:down
```

The first `ivr:up` builds three images and downloads the Piper voice, which takes a few minutes.

See the `asterisk-dialplan` skill in `.claude/skills/` before changing anything here.
