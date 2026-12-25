# Telephony tests

SIPp scenarios driven by pytest (see [ADR 0005](../../docs/adr/0005-python-and-pytest-for-sip-tests.md)). Each scenario calls the sample IVR ([apps/ivr](../../apps/ivr/)) on the compose stack, and the test reads Asterisk's log to see which branch ran. SIPp speaks no WebSocket, so the calls through the SIP bridge ([apps/sip-bridge](../../apps/sip-bridge/)) send their SIP with the `websockets` library instead.

One folder per topic, with Python tests (`test_*.py`) and TypeScript ones (`*.test.ts`) side by side. A test marked `sip` places real calls and needs the IVR stack.

| Folder               | Holds                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ivr/`               | Calls to every IVR branch, every key through the DTMF echo app, each recording against its reference, and the AGI protocol          |
| `tts/`               | Speaking prompts through Piper                                                                                                      |
| `asr/`               | Hearing choices: every menu phrase said to Vosk, calls over the menu, the prompt's echo, and that only Asterisk reaches the engines |
| `bridge/`            | The SIP bridge's limits and policy, and calls through it                                                                            |
| `token/`             | Call tokens: the site signs them and the bridge admits each one once                                                                |
| `turn/`              | The TURN relay, its credentials and its config writer                                                                               |
| `sip/`               | SIP messages, RTP events, every socket Asterisk listens on, and `scenarios/`, one SIPp call each                                    |
| `phone-ui/`          | The browser phone's widget, state machine and JsSIP adapter, with a fake adapter and fake audio                                     |
| `call_mailer/`       | Recordings by email: a browser call's arrives and a SIPp call's doesn't                                                             |
| `telephony_harness/` | What the Python tests share: placing calls, reading the IVR's log, RTP keys, TURN, the test inbox and comparing recordings          |
| `recordings/`        | Recordings of test calls (git-ignored) and the verified references                                                                  |

## Running the tests

Every test runs in the deployed Asterisk image itself: `ivr-tests` in `compose.test.yaml` builds the `test` stage of `deploy/ivr/asterisk/Dockerfile`, which is the `runtime` image plus pytest, uv and SIPp. So the tests use the same OS, Python and files as production, on a laptop and in CI alike, and the host needs only Docker and pnpm. The production build still ends at `runtime`, without any test tools. When the tests run, the repo is mounted read-only at `/repo`, so they always see your current code. `--build` rebuilds the image only when its inputs change.

```sh
pnpm ivr:test       # Python unit tests, no stack needed
pnpm --filter @portfolio/telephony-tests test   # TypeScript unit tests, no stack needed
pnpm ivr:up         # start the SIP bridge, Asterisk, Piper, coturn and tcpdump
pnpm ivr:test:sip   # the SIP calls and the recording checks, about four minutes
pnpm ivr:down
```

The test container sits on the private network next to the running Asterisk. It runs SIPp directly and reads the IVR's notices from a log file Asterisk writes to a shared volume (`IVR_NOTICE_LOG`). To run anything else in it, such as one test, use `docker compose -f compose.yaml -f compose.test.yaml run --rm ivr-tests uv run pytest -k keypad -m sip`.

## Settings

A test never repeats a value that belongs to what it tests. `telephony_harness/config.py` reads them from the files the apps read: `config/voice.json` (tokens, bridge, TURN), the dialplan's `[globals]`, and Asterisk's and coturn's own config files (ports and limits). The IVR's scripts have theirs in `ivr_agi.config`. The tests' own values, such as SIPp's ports, waits and how far a recording may be from its reference, are in `telephony_harness/tests.ini`. `ivr/test_config.py` checks the few values that two programs must hold in formats of their own.

## DTMF through the bridge

`test_dtmf_echo.py` places one call, and its tests check what it left behind. The test presses 4, which joins the call to the DTMF echo app, then holds down 1 to 9, `*`, `#` and `A` to `D` for 2 seconds each, and 0 last. The IVR stays in the call the whole time: it records it, and it keeps the 0 to hang up the app's leg and go back to the menu. SIPp places the call, and the test sends G.711 audio and the RFC 4733 events from its own UDP socket, as a phone would, because SIPp can't send A to D or a long press, and its capture playback needs root. The `ivr-capture` service runs tcpdump inside the Asterisk container's network, only while `pnpm ivr:test:sip` runs (it starts it and stops it afterward, even when tests fail), keeping only telephone-event packets (payload type 101), so it sees both sides of the bridge.

The tests check, from the capture alone:

- every key but 0 leaves the bridge once, in order, held as long as it came in;
- each press goes out in between 5% and 100% as many packets as came in. Asterisk relays each key as a new event, so a press that came in as 43 packets goes out as 5. `-rP` prints the counts;
- no other event code crosses the bridge, and 0 never reaches the app;
- the app says every key, and the caller is back at the menu after 0;
- the recording runs through the bridge: as long as the call, minus the time keys were held (Asterisk sends no audio then), with no silence over 6 seconds.

```sh
docker compose -f compose.yaml -f compose.test.yaml run --rm ivr-tests uv run pytest -m sip tests/telephony/ivr/test_dtmf_echo.py -rP
docker compose -f compose.yaml -f compose.test.yaml cp ivr-capture:/captures/dtmf.pcap .
```

Open `dtmf.pcap` in Wireshark (Telephony, RTP, RTP Streams) to see the packets yourself.

## Choosing by voice

`test_speech.py` has Piper speak for the caller, so it needs no recorded voices. It turns the words into G.711, as a phone would, and gives each phrase in `prompts.ini` to the running Vosk through the IVR's own code. It also says things that must choose nothing, such as "um" and the other phrases in `[speech]`. The menu's own echo, at several delays and volumes, and noise must choose nothing too. Then it places two calls. One says "sample prompt" and "keypad" over the menu, and checks in the IVR's log that each was heard (`event=choice digit=1 by=speech during=prompt heard=sample_prompt confidence=1.00`). The other sends back all it hears, as a loudspeaker would, and must choose nothing. The first call goes straight to Asterisk; the browser call test (M2f) will do the same through coturn.

```sh
docker compose -f compose.yaml -f compose.test.yaml run --rm ivr-tests uv run pytest -m sip tests/telephony/asr/test_speech.py
```

## Reference recordings (FFT)

Each test has a verified reference recording, `<test>--reference.wav`, committed in `tests/telephony/recordings/`. Rotation never deletes it. `test_recordings.py` runs after the calls and compares each test's newest recording with its reference: length within 3 seconds, loudness within 6 dB, and the spectrum, an average of FFTs from SciPy (`scipy.signal.welch`) over 300 to 3400 Hz, with a correlation between 0.7 and 1.0. A recording with no audio fails. A missing prompt, the beep that plays when Piper fails, or silence fails it, while Piper's small changes between calls don't.

To make new references after a deliberate change, run the calls, listen to the newest recordings, then promote them:

```sh
pnpm ivr:test:sip
pnpm ivr:references   # copies each test's newest recording to <test>--reference.wav
```

## Environment variables

The helpers in `telephony_harness` read these; `compose.test.yaml` sets them in `ivr-tests`.

| Variable              | Default                    | What it is                                                  |
| --------------------- | -------------------------- | ----------------------------------------------------------- |
| `SIP_TESTER_PASSWORD` | `tester-test-password`     | The `tester` endpoint's password (see below)                |
| `IVR_NOTICE_LOG`      | `/var/log/ivr/notices.log` | The IVR's notices, and the echo app's (`app=dtmf-echo`)     |
| `IVR_CAPTURE`         | `/captures/dtmf.pcap`      | tcpdump's capture of SIP and telephone events               |
| `IVR_LISTENERS`       | `/listeners/asterisk.json` | Asterisk's sockets, written every second by `ivr-listeners` |
| `IVR_RECORDINGS`      | unset (recordings off)     | Folder of call recordings                                   |
| `MAILPIT_URL`         | `http://mailpit:8025`      | The test inbox                                              |
| `IVR_RECORDINGS_KEEP` | `3`                        | Recordings kept per test, besides its reference             |

## Editor setup

For your editor, and for `pnpm py:lint` and `pnpm py:docs`, the repo's Python is one uv workspace. The root `pyproject.toml` lists `tests/telephony` and `apps/ivr` as members and holds the pytest and Ruff settings ([ADR 0027](../../docs/adr/0027-manage-the-repos-python-as-one-uv-workspace.md)). From the repo root:

```sh
uv sync             # creates .venv at the repo root and installs both packages, editable
```

Point your editor at that interpreter (`.venv\Scripts\python.exe` on Windows, `.venv/bin/python` elsewhere). Imports are absolute: `from telephony_harness.ivr_stack import sipp_run`, `from ivr_agi import tts`. The unit tests also run there with `uv run pytest`. The calls need the test container, since only it can reach Asterisk.

## Call recordings

Every test call is recorded, one file per call, in `tests/telephony/recordings/` in your checkout. The folder is git-ignored, except each test's `--reference.wav` (see above). Each call's test id is a UUID, which the IVR logs as `test=`. Asterisk names the file by it, and the harness then puts the test's name in front, such as `test_an_invalid_digit_returns_to_the_menu--<uuid>.wav`, and after each call only the newest 3 recordings of that test are kept. To keep a different number:

```sh
IVR_RECORDINGS_KEEP=10 pnpm ivr:test:sip
```

```powershell
$env:IVR_RECORDINGS_KEEP = "10"; pnpm ivr:test:sip
```

A call that is refused before it's answered, such as the bad password test, has no recording. CI doesn't keep its recordings: to hear a call, run the tests locally. On Linux, Asterisk's user in the container can't write to a folder you own, so run `chmod 0777 tests/telephony/recordings` once (Docker Desktop on Windows and macOS doesn't need it). The recordings are for people: agents never listen to or parse them themselves, and check calls through the IVR log and the tests, including the FFT comparison below, which reports only pass or fail and the numbers.

## Test password (`SIP_TESTER_PASSWORD`)

SIPp signs in as the `tester` endpoint. Asterisk reads that endpoint's password from `SIP_TESTER_PASSWORD` when it starts, and the test container passes the same variable to the helpers, so one value covers both. It defaults to `tester-test-password` in `compose.test.yaml` and in the helpers, so local runs and CI never need to set it. To use another password, set it before starting the stack and keep it set for the tests:

```sh
export SIP_TESTER_PASSWORD=my-password
pnpm ivr:up && pnpm ivr:test:sip
```

Outside `compose.test.yaml`, Asterisk gives `tester` a random password, so a production stack has no known SIP credentials.

## Adding a compose file

The pnpm scripts pass `-f compose.yaml -f compose.test.yaml`. To add a local override, run the same command with another `-f`, and start the stack with the same files:

```sh
docker compose -f compose.yaml -f compose.test.yaml -f compose.override.yaml run --rm --build ivr-tests uv run pytest -m sip
```

No test depends on a fixed IP: SIPp reaches Asterisk by its service name.
