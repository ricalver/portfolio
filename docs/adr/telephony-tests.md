# Telephony tests

## 0005 SIPp driven by pytest

SIPp scenarios cover SIP behavior, and pytest starts them and checks the results. Calls from a real browser stay in Playwright.

## 0027 One uv workspace for Python

The root `pyproject.toml` is a uv workspace, so the editor, pytest and CI share one `.venv` and one `uv.lock`. Each member is a normal package with absolute imports, and nothing edits `sys.path`. A new Python app joins by being added to `members`. Release version bumps cover each member's `pyproject.toml` and `uv.lock`.

- **Tests run in the image that is deployed.** A `test` stage adds pytest, uv and SIPp to Asterisk's `runtime` stage, which stays the default build target.
- The prompt-speaking script uses only the standard library, so Asterisk can run it on its own.

## 0030 DTMF across a bridge, and reference recordings

Menu option 4 connects the caller to a second app, to show that every key, `A` to `D` and long presses included, crosses the IVR's bridge.

- **One Asterisk.** The second app is a context in it, dialed over loopback. It needs no password, because nothing else can send from `127.0.0.1`. PJSIP doesn't read `/etc/hosts`, so the contact is the address, not `localhost`.
- **The IVR stays in the call.** It keeps recording, and 0 brings the caller back to the menu.
- **The test sends the keys itself with Scapy**, because SIPp can't send `A` to `D` or long presses. A test-only container counts packets with tcpdump in Asterisk's network namespace, so it must restart whenever Asterisk does.
- **Asterisk relays each key as a new event:** same key, order and duration, but far fewer packets (5 where 43 came in). The tests check the first three exactly, and the packet count within a wide 5% to 100%. They are there to show the behavior, not to hunt for bugs.
- Asterisk sends no audio while a key is held, so recordings lack those seconds.

**Reference recordings.** Each test's newest recording is compared with a committed reference by length, loudness and spectrum (SciPy). One with no audio fails. A deliberate change to a prompt or script needs new references (`pnpm ivr:references`) after the owner has listened to them.

## 0036 Browser calls against the real stack

Playwright places real calls from the phone to Asterisk in Chromium and Firefox, because a call can look connected and still be silent. Only the microphone's sound is a stand-in.

- **Checked from both ends:** an FFT of the audio the browser receives, and the IVR's log. A recognized phrase proves audio got in, and the echo test's tones prove it got out.
- The caller's audio is played through Web Audio, because the browsers' fake microphones can't play a file in Firefox or wait for a prompt in Chromium. Firefox needs an output device for that, so CI starts PulseAudio. WebKit can't be given a microphone, so it isn't covered.
- The site is its production image. Static pages decide at build time whether to show the phone, so `VOICE_ENABLED` is a build argument; the secrets are read at run time.
- The suite has its own config and CI job, and places one call at a time, because a browser can't tag its call for the log.
