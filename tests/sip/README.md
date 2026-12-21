# SIP tests

SIPp scenarios driven by pytest (see [ADR 0005](../../docs/adr/0005-python-and-pytest-for-sip-tests.md)). Each scenario calls the sample IVR ([apps/ivr](../../apps/ivr/)) on the compose stack, and the test reads Asterisk's log to see which branch ran.

| File                      | Holds                                                              |
| ------------------------- | ------------------------------------------------------------------ |
| `scenarios/*.xml`         | One SIPp call each: every IVR branch, no input, and a bad password |
| `tests/test_ivr.py`       | The calls, marked `sip`; they need the IVR stack                   |
| `tests/test_tts_agi.py`   | Unit tests for the IVR's text to speech script                     |
| `tests/test_ivr_stack.py` | Unit tests for the helpers                                         |
| `ivr_stack.py`            | Runs SIPp in its container and reads the IVR's log                 |
| `sipp/Dockerfile`         | The SIPp image; compose.test.yaml puts it on the private network   |

```sh
pnpm py:lint        # Ruff: lint, format and docstrings
pnpm py:docs        # pdoc API docs for the Python code, in docs/api-python
pnpm py:test        # unit tests only, no stack needed
pnpm ivr:up         # start Asterisk and Piper
pnpm py:test:sip    # the SIPp calls (about a minute and a half)
pnpm ivr:down
```

## Test password (`SIP_TESTER_PASSWORD`)

SIPp signs in as the `tester` endpoint. Asterisk reads that endpoint's password from `SIP_TESTER_PASSWORD` when it starts, and the helpers send the same variable, so one value covers both. It defaults to `tester-test-password` in `compose.test.yaml` and in the helpers, so local runs and CI never need to set it. To use another password, set it before starting the stack and keep it set for the tests:

```sh
export SIP_TESTER_PASSWORD=my-password
pnpm ivr:up && pnpm py:test:sip
```

Outside `compose.test.yaml`, Asterisk gives `tester` a random password, so a production stack has no known SIP credentials.

## Compose files (`COMPOSE_FILE`)

The calls run `docker compose`, which needs the test settings in `compose.test.yaml` (known SIP passwords and the SIPp service) on top of `compose.yaml`. The helpers read the list from the `COMPOSE_FILE` environment variable and default to `compose.yaml` plus `compose.test.yaml`, so you only set it to add a file, such as a local override:

```sh
# macOS or Linux (files are separated by ":")
COMPOSE_FILE=compose.yaml:compose.test.yaml:compose.override.yaml pnpm py:test:sip
```

```powershell
# Windows PowerShell (files are separated by ";")
$env:COMPOSE_FILE = "compose.yaml;compose.test.yaml;compose.override.yaml"; pnpm py:test:sip
```

Start the stack with the same files you test with, or the calls reach a stack without the test passwords. No test depends on a fixed IP: SIPp reaches Asterisk by its service name.
