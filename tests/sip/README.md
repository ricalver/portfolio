# SIP tests

SIPp scenarios driven by pytest (see [ADR 0005](../../docs/adr/0005-python-and-pytest-for-sip-tests.md)). Each scenario calls the sample IVR ([apps/ivr](../../apps/ivr/)) on the compose stack, and the test reads Asterisk's log to see which branch ran. SIPp speaks no WebSocket, so the calls through the SIP bridge ([apps/sip-bridge](../../apps/sip-bridge/)) send their SIP with the `websockets` library instead.

| File                           | Holds                                                              |
| ------------------------------ | ------------------------------------------------------------------ |
| `scenarios/*.xml`              | One SIPp call each: every IVR branch, no input, and a bad password |
| `sip_harness/ivr_stack.py`     | Runs SIPp and reads the IVR's notice log                           |
| `sip_harness/sip_helpers.py`   | Builds a SIPp command line                                         |
| `sip_harness/bridge_client.py` | Signs call tokens and sends SIP through the bridge's WebSocket     |
| `tests/test_ivr.py`            | The calls, marked `sip`; they need the IVR stack                   |
| `tests/test_bridge.py`         | Calls through the bridge, and what it refuses, marked `sip`        |
| `tests/test_*.py`              | Unit tests for the harness                                         |

## Running the tests

Every test runs in the deployed Asterisk image itself: `ivr-tests` in `compose.test.yaml` builds the `test` stage of `deploy/ivr/asterisk/Dockerfile`, which is the `runtime` image plus pytest, uv and SIPp. So the tests use the same OS, Python and files as production, on a laptop and in CI alike, and the host needs only Docker and pnpm. The production build still ends at `runtime`, without any test tools. When the tests run, the repo is mounted read-only at `/repo`, so they always see your current code. `--build` rebuilds the image only when its inputs change.

```sh
pnpm ivr:test       # unit tests (apps/ivr and tests/sip), no stack needed
pnpm ivr:up         # start the bridge, Asterisk and Piper with the test settings
pnpm ivr:test:sip   # the SIP calls, about two and a half minutes
pnpm ivr:down
```

The test container sits on the private network next to the running Asterisk. It runs SIPp directly and reads the IVR's notices from a log file Asterisk writes to a shared volume (`IVR_NOTICE_LOG`). To run anything else in it, such as one test, use `docker compose -f compose.yaml -f compose.test.yaml run --rm ivr-tests uv run pytest -k keypad -m sip`.

## Editor setup

For your editor, and for `pnpm py:lint` and `pnpm py:docs`, the repo's Python is one uv workspace. The root `pyproject.toml` lists `tests/sip` and `apps/ivr` as members and holds the pytest and Ruff settings ([ADR 0027](../../docs/adr/0027-manage-the-repos-python-as-one-uv-workspace.md)). From the repo root:

```sh
uv sync             # creates .venv at the repo root and installs both packages, editable
```

Point your editor at that interpreter (`.venv\Scripts\python.exe` on Windows, `.venv/bin/python` elsewhere). Imports are absolute: `from sip_harness.ivr_stack import sipp_run`, `from ivr_agi import tts`. The unit tests also run there with `uv run pytest`. The calls need the test container, since only it can reach Asterisk.

## Call recordings

Every test call is recorded, one file per call, in `tests/sip/recordings/` in your checkout. The folder is git-ignored. Each file is named after the test, such as `test_an_invalid_digit_returns_to_the_menu--1a2b3c4d.wav`, and after each call only the newest 3 recordings of that test are kept. To keep a different number:

```sh
IVR_RECORDINGS_KEEP=10 pnpm ivr:test:sip
```

```powershell
$env:IVR_RECORDINGS_KEEP = "10"; pnpm ivr:test:sip
```

A call that is refused before it's answered, such as the bad password test, has no recording. CI uploads the run's recordings as the `ivr-call-recordings` artifact for 7 days. On Linux, Asterisk's user in the container can't write to a folder you own, so run `chmod 0777 tests/sip/recordings` once (Docker Desktop on Windows and macOS doesn't need it). The recordings are for people only: agents never listen to or parse them, and check calls through the IVR log instead.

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
