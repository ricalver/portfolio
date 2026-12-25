# IVR app

The sample IVR that the browser phone calls (M2). Asterisk runs it; the containers and service configs are in [deploy/ivr](../../deploy/ivr/).

- `extensions.conf`: the dialplan. 1 plays a sample prompt, 2 reads back the digits you key, 3 is an echo test, 4 joins the call to the DTMF echo app, anything else is invalid, and no input hangs up. Callers can press the key or say the choice. Each step logs an `IVR call=... test=... event=...` notice that the SIP tests read.
- `call_apps/dtmf-echo.conf`: the DTMF echo app that option 4 reaches. It runs in the IVR's own Asterisk, which calls it over loopback, says each key it gets, 1 to 9, `*`, `#` and A to D, and logs `IVR app=dtmf-echo ... event=key key=...`. The IVR stays in the call and keeps recording; 0 hangs up the app's leg and goes back to the menu (`end-echo-leg` in `deploy/ivr/asterisk/config/features.conf`).
- `ivr_agi/prompts.ini`: what the IVR says, as text. Edit a line and the next call speaks it. Its `[speech:menu]` section lists what callers can say for each key, and `[speech]` what they may say that chooses nothing.
- `ivr_agi/ivr.ini`: how the scripts work: the addresses of Piper and Vosk, the voice and its pace, how sure Vosk must be, waits and limits. `ivr_agi/config.py` reads it and `prompts.ini` once, as `CONFIG`, for the scripts and the tests alike. The dialplan's own waits are the `[globals]` of `extensions.conf`.
- `ivr_agi/tts.py`: speaks a prompt through Piper at call time, caches the audio by its text, and hands the file to the dialplan.
