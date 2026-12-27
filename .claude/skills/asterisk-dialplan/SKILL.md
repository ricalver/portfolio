---
name: asterisk-dialplan
description: How to change the sample IVR dialplan and PJSIP config safely and verify it. Use when editing anything under apps/ivr/ or deploy/ivr/.
---

# Changing the Asterisk sample IVR

## Files (M2+)

The IVR app is in `apps/ivr/`; the containers and service configs are in `deploy/ivr/`.

- `apps/ivr/extensions.conf`: the IVR dialplan. Each step logs an `IVR call=... test=... event=...` notice that the tests read.
- `deploy/ivr/asterisk/config/pjsip.conf.template`: the WebRTC endpoint (`browser`, WebSocket, no password: it matches only the SIP bridge's address, ADR 0029), the SIPp test endpoint (`tester`, UDP) and the private-network ACL. `docker-entrypoint.sh` fills in the tester password and the bridge's host name and sets the ACL to the container's own network, so no address is fixed.
- `apps/ivr/call_apps/dtmf-echo.conf`: the DTMF echo app that option 4 dials. It runs in the same Asterisk: option 4 dials `ivr-bridge` at `127.0.0.1` and the call comes back in over loopback. It logs `IVR app=dtmf-echo ...` notices to the IVR's log, under the call's test id.
- `apps/ivr/call_apps/call-return.conf`: the call return app (ADR 0044), at its own extension (`callback.extension` in `config/voice.json`), included in the `ivr` context. It hangs up, then after the delay the bridge sends (`X-Callback-Delay`) calls the browser back through the bridge's WebSocket (`CHANNEL(pjsip,remote_addr)`), with the bridge's `X-Callback-Id`. Its notices carry `app=call-return`.
- `apps/ivr/ivr_agi/prompts.ini`: every prompt, as text. `apps/ivr/ivr_agi/tts.py` speaks it through Piper at call time and caches it. There are no recorded prompts; a new prompt is a new line here plus `Gosub(say,s,1(<name>))` in the dialplan. Only a step that plays the file itself, so a key can stop it, uses `Gosub(tts,s,1(<name>))` and `${TTS_FILE}`.
- `Gosub(log,s,1(event=...))` writes every `IVR ...` notice, with the call and test ids. The hangup notice comes from a hangup handler (`log-hangup`), not an `h` extension, since a caller may hang up inside a routine.
- `apps/ivr/ivr_agi/ivr.ini`: the scripts' settings (addresses, voice, waits, limits). `ivr_agi/config.py` reads both files once; use its `CONFIG` instead of reading them again. The dialplan's waits and limits are `[globals]`, not numbers in the steps.
- `[speech:menu]` in `prompts.ini`: the phrases callers can say, by key. `[speech]` lists what chooses nothing. `apps/ivr/ivr_agi/listen.py` (`EAGI`) plays the menu and takes a key or a phrase through Vosk, then sets `CHOICE`, `CHOICE_BY` (`dtmf` or `speech`), `CHOICE_DURING` (`prompt` or `wait`), `CHOICE_HEARD` and `CHOICE_CONFIDENCE`, which the `event=choice` notice logs.
- `deploy/ivr/asterisk/config/modules.conf`: `autoload = no`. A new dialplan application needs its module listed here.

## The menu contract

Tests depend on this exact behavior. Changing it means changing the SIP and Playwright tests in the same PR.

| Input       | Result                                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| 1           | Plays the sample prompt, returns to the menu (`from=sample`)                                                |
| 2           | Reads back up to `KEYPAD_DIGITS` (8) digits ended by # (DTMF check), returns to the menu (`from=keypad`)    |
| 3           | Echo test until #, returns to the menu (`from=echo`)                                                        |
| 4           | Joins the DTMF echo app, which says each key; 0 hangs up the app and returns to the menu (`from=dtmf-echo`) |
| other digit | "Not a valid option", returns to the menu (`from=invalid`)                                                  |
| no input    | After `MENU_WAIT` (8) seconds: "We did not hear a choice" and the menu again (`from=noinput`)               |
| 3rd silence | `MAX_NO_INPUT` silences in a row: says goodbye and hangs up                                                 |

At the menu, saying one of a key's phrases in `prompts.ini` does the same as pressing the key, also while the prompt plays. Write a menu's numbers as words, so `prompt_echo.py` can tell the prompt's echo from the caller. Speech that matches no phrase is ignored, so it counts as no input.

Each time the menu plays it logs `event=menu from=<step>`: `start` on the first time, then the step that led back to it, so tests can check every return. A choice resets the silence count. Calls end after `MAX_CALL_SECONDS` (3 minutes) whatever happens.

When `IVR_RECORDINGS` is set (`compose.test.yaml` only), calls with a valid `X-Test-Id` are recorded there with MixMonitor, named after the id. An id with anything but letters, digits, `_` and `-` is dropped, so it can't pick the file path. Production never sets it.

Every call on the `browser` endpoint is also recorded into `IVR_CALL_RECORDINGS`, and the call mailer emails it to the owner when the call ends (ADR 0037). Asterisk writes a hidden file and renames it at the end; keep that, or the mailer sends half a call.

## Rules

1. LF line endings only (`.gitattributes` enforces it). CRLF silently breaks dialplan parsing.
2. No PSTN trunk, no voicemail. The only `Dial()`s are option 4, to `PJSIP/ivr-bridge` (the DTMF echo app, over loopback in the same Asterisk), and the call return app's callback, to the browser that asked, through the bridge. Callers' endpoints keep the IVR context only.
3. Keep the IVR in the option 4 call: it records through the bridge and listens for 0 (`end-echo-leg` in `features.conf`). The DTMF tests depend on it (ADR 0030).
4. Keep `allow_guest=no` and never add an endpoint that does not require auth.
5. Only the DMZ host's addresses may reach the transport. Do not widen ACLs.

## Verifying a change

```sh
pnpm ivr:up
docker compose exec asterisk asterisk -rx "dialplan show ivr"
docker compose exec asterisk asterisk -rx "pjsip show endpoints"
docker compose logs asterisk | grep -iE "warning|error"
```

Configs are baked into the image, so rebuild (`pnpm ivr:up` again) after a change rather than `dialplan reload`. Then run the SIP tests for every branch (`pnpm ivr:test:sip`) and, once it exists, the Playwright `@sip` call test. A config change is done only when all of them pass and the log shows no new warnings.
