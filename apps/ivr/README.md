# IVR app

The sample IVR that the browser phone calls (M2). Asterisk runs it; the containers and service configs are in [deploy/ivr](../../deploy/ivr/).

- `extensions.conf`: the dialplan. 1 plays a sample prompt, 2 reads back the digits you key, 3 is an echo test, 4 joins the call to the DTMF echo app, anything else is invalid, and no input hangs up. Callers can press the key or say the choice. Each step logs an `IVR call=... test=... event=...` notice that the SIP tests read.
- `dtmf-echo.conf`: the DTMF echo app that option 4 reaches. It runs in the IVR's own Asterisk, which calls it over loopback, says each key it gets, 1 to 9, `*`, `#` and A to D, and logs `IVR app=dtmf-echo ... event=key key=...`. The IVR stays in the call and keeps recording; 0 hangs up the app's leg and goes back to the menu (`end-echo-leg` in `deploy/ivr/asterisk/config/features.conf`).
- `prompts.ini`: what the IVR says, as text. Edit a line and the next call speaks it. `length` in `[voice]` sets how slowly. Its `[speech:menu]` section lists what callers can say for each key, and `[speech]` what they may say that chooses nothing.
- `ivr_agi/tts.py`: speaks a prompt through Piper at call time, caches the audio by its text, and hands the file to the dialplan.
- `ivr_agi/listen.py`: plays the menu and takes a key or a spoken choice. It streams the caller's audio to Vosk with the menu's phrases as the only ones Vosk may hear ([ADR 0035](../../docs/adr/ivr-and-phone.md#0035-menu-choices-heard-by-vosk)). Both work at any time and stop the prompt. Without Vosk, keys still work.
- `ivr_agi/prompt_echo.py`: tells the caller from the menu's own echo, so a loudspeaker can't choose. `docker compose logs asterisk` shows what was heard at each menu and why it wasn't taken (`IVR listen call=... heard two@3.1/1.00: choice 2`).
- `agi-bin/`: the two scripts Asterisk starts, which only call `ivr_agi`.

`ivr_agi` is a Python package (`pyproject.toml`, part of the root uv workspace), so tests import it as `from ivr_agi import tts`; the Asterisk image holds a copy beside `agi-bin`. Its unit tests are in `tests/`, and the calls that cover every branch are in [tests/sip](../../tests/sip/). To add a phrase, put it after its key in `prompts.ini`; there is no model to train. Vosk must know each word (it logs `Ignoring word missing in vocabulary` when it doesn't), so `pnpm ivr:test:sip` says every phrase to it.

See the `asterisk-dialplan` skill before changing the menu.
