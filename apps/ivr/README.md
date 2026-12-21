# IVR app

The sample IVR that the browser phone calls (M2). Asterisk runs it; the containers and service configs are in [deploy/ivr](../../deploy/ivr/).

- `extensions.conf`: the dialplan. 1 plays a sample prompt, 2 reads back the digits you key, 3 is an echo test, 4 joins the call to the DTMF echo app, anything else is invalid, and no input hangs up. Each step logs an `IVR call=... test=... event=...` notice that the SIP tests read.
- `dtmf-echo.conf`: the DTMF echo app that option 4 reaches. It runs in the IVR's own Asterisk, which calls it over loopback, says each key it gets, 1 to 9, `*`, `#` and A to D, and logs `IVR app=dtmf-echo ... event=key key=...`. The IVR stays in the call and keeps recording; 0 hangs up the app's leg and goes back to the menu (`end-echo-leg` in `deploy/ivr/asterisk/config/features.conf`).
- `prompts.ini`: what the IVR says, as text. Edit a line and the next call speaks it.
- `ivr_agi/tts.py`: speaks a prompt through Piper at call time, caches the audio by its text, and hands the file to the dialplan. Standard library only.

`ivr_agi` is a Python package (`pyproject.toml`, part of the root uv workspace), so tests import it as `from ivr_agi import tts`; Asterisk still runs `tts.py` on its own, since it uses only the standard library. Its unit tests are in `tests/`, and the calls that cover every branch are in [tests/sip](../../tests/sip/). See the `asterisk-dialplan` skill before changing the menu.
