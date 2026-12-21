# SIP tests

SIPp scenarios driven by pytest (see [ADR 0005](../../docs/adr/0005-python-and-pytest-for-sip-tests.md)). Each scenario calls the sample IVR ([apps/ivr](../../apps/ivr/)) on the compose stack, and the test reads Asterisk's log to see which branch ran.

| File                         | Holds                                                              |
| ---------------------------- | ------------------------------------------------------------------ |
| `scenarios/*.xml`            | One SIPp call each: every IVR branch, no input, and a bad password |
| `sip_harness/ivr_stack.py`   | Runs SIPp in its container and reads the IVR's log                 |
| `sip_harness/sip_helpers.py` | Builds a SIPp command line                                         |
| `tests/test_ivr.py`          | The calls, marked `sip`; they need the IVR stack                   |
| `tests/test_*.py`            | Unit tests for the harness                                         |
| `sipp/Dockerfile`            | The SIPp image; compose.test.yaml puts it on the private network   |

## Python setup

The repo's Python is one uv workspace: the root `pyproject.toml` lists `tests/sip` and `apps/ivr` as members and holds the pytest and Ruff settings ([ADR 0027](../../docs/adr/0027-manage-the-repos-python-as-one-uv-workspace.md)). From the repo root:

```sh
uv sync             # creates .venv at the repo root and installs both packages, editable
```

Point your editor at that interpreter (`.venv\Scripts\python.exe` on Windows, `.venv/bin/python` elsewhere). Imports are absolute and need nothing else: `from sip_harness.ivr_stack import sipp_run`, `from ivr_agi import tts`. If one fails, run `uv sync` again.

```sh
pnpm py:lint        # Ruff: lint, format and docstrings
pnpm py:docs        # pdoc API docs for the Python code, in docs/api-python
pnpm ivr:test       # unit tests only, no stack needed
pnpm ivr:up         # start Asterisk and Piper
pnpm ivr:test:sip   # the SIPp calls (about a minute and a half)
pnpm ivr:down
```

## Test password (`SIP_TESTER_PASSWORD`)

SIPp signs in as the `tester` endpoint. Asterisk reads that endpoint's password from `SIP_TESTER_PASSWORD` when it starts, and the helpers send the same variable, so one value covers both. It defaults to `tester-test-password` in `compose.test.yaml` and in the helpers, so local runs and CI never need to set it. To use another password, set it before starting the stack and keep it set for the tests:

```sh
export SIP_TESTER_PASSWORD=my-password
pnpm ivr:up && pnpm ivr:test:sip
```

Outside `compose.test.yaml`, Asterisk gives `tester` a random password, so a production stack has no known SIP credentials.

## Compose files (`COMPOSE_FILE`)

The calls run `docker compose`, which needs the test settings in `compose.test.yaml` (known SIP passwords and the SIPp service) on top of `compose.yaml`. The helpers read the list from the `COMPOSE_FILE` environment variable and default to `compose.yaml` plus `compose.test.yaml`, so you only set it to add a file, such as a local override:

```sh
# macOS or Linux (files are separated by ":")
COMPOSE_FILE=compose.yaml:compose.test.yaml:compose.override.yaml pnpm ivr:test:sip
```

```powershell
# Windows PowerShell (files are separated by ";")
$env:COMPOSE_FILE = "compose.yaml;compose.test.yaml;compose.override.yaml"; pnpm ivr:test:sip
```

Start the stack with the same files you test with, or the calls reach a stack without the test passwords. No test depends on a fixed IP: SIPp reaches Asterisk by its service name.
