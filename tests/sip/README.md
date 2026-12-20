# SIP tests

SIPp scenarios driven by pytest (see [ADR 0005](../../docs/adr/0005-python-and-pytest-for-sip-tests.md)). Each scenario calls the sample IVR on the compose stack and the test reads Asterisk's log to see which branch ran.

| File                        | Holds                                                               |
| --------------------------- | ------------------------------------------------------------------- |
| `scenarios/*.xml`           | One SIPp call each: every IVR branch, no input, and a bad password  |
| `tests/test_ivr.py`         | The calls, marked `sip`; they need the voice stack                  |
| `tests/test_tts_agi.py`     | Unit tests for the IVR's text to speech script                      |
| `tests/test_voice_stack.py` | Unit tests for the helpers                                          |
| `voice_stack.py`            | Runs SIPp in its container and reads the IVR's log                  |
| `sipp/Dockerfile`           | The SIPp image; compose.test.yaml puts it on the private network    |

```sh
pnpm py:lint        # Ruff
pnpm py:test        # unit tests only, no stack needed
pnpm voice:up       # start Asterisk and Piper
pnpm py:test:sip    # the SIPp calls (about a minute and a half)
pnpm voice:down
```
