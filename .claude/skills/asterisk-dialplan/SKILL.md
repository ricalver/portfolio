---
name: asterisk-dialplan
description: How to change the sample IVR dialplan and PJSIP config safely and verify it. Use when editing anything under voice/asterisk/.
---

# Changing the Asterisk sample IVR

## Files (M2+)

- `voice/asterisk/extensions.conf`: the IVR dialplan.
- `voice/asterisk/pjsip.conf`: the WebRTC endpoint, the bridge's transport and test users.
- `voice/asterisk/sounds/`: prompts, committed as binary.

## The menu contract

Tests depend on this exact behaviour. Changing it means changing the SIP and Playwright tests in the same PR.

| Input       | Result                                     |
| ----------- | ------------------------------------------ |
| 1           | Plays the sample prompt, returns to menu   |
| 2           | Reads back the digits pressed (DTMF check) |
| 3           | Echo test                                  |
| other digit | "Invalid option", re-prompts               |
| no input    | Hangs up after the timeout                 |

## Rules

1. LF line endings only (`.gitattributes` enforces it). CRLF silently breaks dialplan parsing.
2. No PSTN trunk, no voicemail, no `Dial()` to anything outside the IVR context. The endpoint's context must be the IVR context only.
3. Keep `allow_guest=no` and never add an endpoint that does not require auth.
4. Only the DMZ host's addresses may reach the transport. Do not widen ACLs.

## Verifying a change

```sh
docker compose up -d asterisk
docker compose exec asterisk asterisk -rx "dialplan reload"
docker compose exec asterisk asterisk -rx "dialplan show ivr"
docker compose exec asterisk asterisk -rx "pjsip show endpoints"
docker compose logs asterisk | grep -iE "warning|error"
```

Then run the SIP tests for every branch (`-m sip`) and the Playwright `@sip` call test. A config change is done only when all of them pass and the log shows no new warnings.
