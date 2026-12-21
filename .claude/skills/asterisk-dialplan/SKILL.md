---
name: asterisk-dialplan
description: How to change the sample IVR dialplan and PJSIP config safely and verify it. Use when editing anything under apps/ivr/ or deploy/ivr/.
---

# Changing the Asterisk sample IVR

## Files (M2+)

The IVR app is in `apps/ivr/`; the containers and service configs are in `deploy/ivr/`.

- `apps/ivr/extensions.conf`: the IVR dialplan. Each step logs an `IVR call=... test=... event=...` notice that the tests read.
- `deploy/ivr/asterisk/config/pjsip.conf.template`: the WebRTC endpoint (`browser`, WebSocket), the SIPp test endpoint (`tester`, UDP) and the private-network ACL. `docker-entrypoint.sh` fills in the passwords and sets the ACL to the container's own network, so no address is fixed.
- `apps/ivr/prompts.ini`: every prompt, as text. `apps/ivr/ivr_agi/tts.py` speaks it through Piper at call time and caches it. There are no recorded prompts; a new prompt is a new line here plus `Gosub(tts,s,1(<name>))` and `Playback(${TTS_FILE})` in the dialplan.
- `deploy/ivr/asterisk/config/modules.conf`: `autoload = no`. A new dialplan application needs its module listed here.

## The menu contract

Tests depend on this exact behavior. Changing it means changing the SIP and Playwright tests in the same PR.

| Input       | Result                                            |
| ----------- | ------------------------------------------------- |
| 1           | Plays the sample prompt, returns to menu          |
| 2           | Reads back up to 8 digits ended by # (DTMF check) |
| 3           | Echo test until #, then the menu                  |
| other digit | "Not a valid option", re-prompts                  |
| no input    | Says goodbye and hangs up after 8 seconds         |

Calls end after 3 minutes whatever happens (`TIMEOUT(absolute)`).

## Rules

1. LF line endings only (`.gitattributes` enforces it). CRLF silently breaks dialplan parsing.
2. No PSTN trunk, no voicemail, no `Dial()` to anything outside the IVR context. The endpoint's context must be the IVR context only.
3. Keep `allow_guest=no` and never add an endpoint that does not require auth.
4. Only the DMZ host's addresses may reach the transport. Do not widen ACLs.

## Verifying a change

```sh
pnpm ivr:up
docker compose exec asterisk asterisk -rx "dialplan show ivr"
docker compose exec asterisk asterisk -rx "pjsip show endpoints"
docker compose logs asterisk | grep -iE "warning|error"
```

Configs are baked into the image, so rebuild (`pnpm ivr:up` again) after a change rather than `dialplan reload`. Then run the SIP tests for every branch (`pnpm ivr:test:sip`) and, once it exists, the Playwright `@sip` call test. A config change is done only when all of them pass and the log shows no new warnings.
