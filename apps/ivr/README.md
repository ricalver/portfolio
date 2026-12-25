# IVR app

The sample IVR that the browser phone calls (M2). Asterisk runs it; the containers and service configs are in [deploy/ivr](../../deploy/ivr/).

- `extensions.conf`: the dialplan. 1 plays a sample prompt, 2 reads back the digits you key, 3 is an echo test, 4 joins the call to the DTMF echo app, anything else is invalid, and no input hangs up. Callers can press the key or say the choice. Each step logs an `IVR call=... test=... event=...` notice that the SIP tests read.
- `call_apps/dtmf-echo.conf`: the DTMF echo app that option 4 reaches. It runs in the IVR's own Asterisk, which calls it over loopback, says each key it gets, 1 to 9, `*`, `#` and A to D, and logs `IVR app=dtmf-echo ... event=key key=...`. The IVR stays in the call and keeps recording; 0 hangs up the app's leg and goes back to the menu (`end-echo-leg` in `deploy/ivr/asterisk/config/features.conf`).
- `ivr_agi/prompts.ini`: what the IVR says, as text. Edit a line and the next call speaks it. Its `[speech:menu]` section lists what callers can say for each key, and `[speech]` what they may say that chooses nothing.
- `ivr_agi/ivr.ini`: how the scripts work: the addresses of Piper and Vosk, the voice and its pace, how sure Vosk must be, waits and limits. `ivr_agi/config.py` reads it and `prompts.ini` once, as `CONFIG`, for the scripts and the tests alike. The dialplan's own waits are the `[globals]` of `extensions.conf`.
- `ivr_agi/tts.py`: speaks a prompt through Piper at call time, caches the audio by its text, and hands the file to the dialplan.
- `ivr_agi/listen.py`: plays the menu and takes a key or a spoken choice. It streams the caller's audio to Vosk with the menu's phrases as the only ones Vosk may hear ([ADR 0035](../../docs/adr/0035-hear-menu-choices-with-vosk.md)). Both work at any time and stop the prompt. Without Vosk, keys still work.
- `call_apps/prompt_echo.py`: tells the caller from the menu's own echo, so a loudspeaker can't choose. `docker compose logs asterisk` shows what was heard at each menu and why it wasn't taken (`IVR listen call=... heard two@3.1/1.00: choice 2`).
- `call_apps/call_mailer/`: emails the recording of each browser call to the owner ([README](call_apps/call_mailer/README.md)). It runs in its own container.
- `agi-bin/`: the two scripts Asterisk starts, which only call `ivr_agi`.

`ivr_agi` holds the general steps and `call_apps` what only this IVR needs. Both are Python packages of one project (`pyproject.toml`, part of the root uv workspace), so tests import them as `from ivr_agi import tts`; the Asterisk image holds copies in `agi-bin`. Their unit tests, and the calls that cover every branch, are in [tests/telephony](../../tests/telephony/). To add a phrase, put it after its key in `prompts.ini`; there is no model to train. Vosk must know each word (it logs `Ignoring word missing in vocabulary` when it doesn't), so `pnpm ivr:test:sip` says every phrase to it.

See the `asterisk-dialplan` skill before changing the menu.
