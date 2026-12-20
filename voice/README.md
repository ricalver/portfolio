# Voice

The sample IVR that the browser phone calls (M2). Both containers run on the private Docker network only, so nothing outside the stack can reach Asterisk ([ADR 0004](../docs/adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md), [ADR 0026](../docs/adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)).

- `asterisk/`: Asterisk 22 LTS on Ubuntu 26.04. `config/` holds every config Asterisk loads, `agi/tts.py` speaks prompts through Piper, and `docker-entrypoint.sh` fills in the SIP passwords.
- `asterisk/config/prompts.ini`: what the IVR says, as text. Edit a line and the next call speaks it.
- `piper/`: Piper text to speech, with its voice built into the image.
- `coturn/`: the TURN relay locked to Asterisk (coming in M2c).

## Run it

```sh
pnpm voice:up       # Asterisk and Piper with the test passwords (compose.test.yaml)
pnpm voice:logs     # follow the IVR's log; each step writes an "IVR ..." line
pnpm py:test:sip    # call every IVR branch with SIPp
pnpm voice:down
```

The first `voice:up` builds three images and downloads the Piper voice, which takes a few minutes.

See the `asterisk-dialplan` skill in `.claude/skills/` before changing anything here.
