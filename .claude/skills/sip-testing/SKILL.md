---
name: sip-testing
description: How to write and run SIPp scenarios with their pytest wrappers against the local Asterisk IVR. Use when adding or changing anything under tests/telephony/.
---

# SIP tests with SIPp and pytest

## Layout

- `tests/telephony/sip/scenarios/*.xml`: SIPp scenario files, one behavior each.
- `tests/telephony/<topic>/test_*.py`: pytest modules (a package, with `__init__.py`). Calls go through `telephony_harness.ivr_stack`, which runs SIPp and reads the IVR's notice log (`IVR_NOTICE_LOG`, a volume shared with Asterisk).
- `ivr-tests` in `compose.test.yaml`: the `test` stage of `deploy/ivr/asterisk/Dockerfile`, the deployed Asterisk image plus pytest, uv and SIPp, on the private network. Every test runs in it; Docker picks its address. Never install test tools in the `runtime` stage.
- `tests/telephony/telephony_harness/`: the `telephony_harness` package (`ivr_stack`, `sip_helpers`, `bridge_client` for calls through the SIP bridge's WebSocket, which SIPp can't speak, `turn_client` for the coturn relay, and `speech` for a caller who talks). Tests import it absolutely: `from telephony_harness.ivr_stack import sipp_run`.
- `tests/telephony/pyproject.toml`: the `portfolio-telephony-tests` package. pytest, Ruff and the dev tools are configured once in the root `pyproject.toml`, a uv workspace; `uv sync` installs every member, editable, into the root `.venv`. No `sys.path` or `pythonpath` tricks: if an import fails, run `uv sync`.

## Running

```sh
pnpm py:lint                  # Ruff lint, format and docstring check
pnpm py:docs                  # pdoc API docs in docs/api-python
pnpm ivr:test                 # unit tests in the Asterisk test image; `sip` tests are skipped by default
pnpm ivr:up                   # start the bridge, Asterisk, Piper and tcpdump
pnpm ivr:test:sip             # only the calls, in the Asterisk test image
```

## Writing a scenario

1. Start from the closest existing scenario. Keep one behavior per file: REGISTER with auth, OPTIONS ping, INVITE to IVR branch N, bad credentials, CANCEL before answer, BYE after answer.
2. Use `[service]`, `[remote_ip]` and injection files for credentials. Never hard-code passwords in the XML; test credentials come from `compose.test.yaml`.
3. Expect specific responses (`401` then `200`, `403` for bad auth) rather than "any final response".
4. DTMF goes as SIP INFO (`application/dtmf-relay`), which the `tester` endpoint expects. Echo() sends DTMF back, so expect an INFO from Asterisk after # in the echo branch.
5. Put `[test_id]` in the `X-Test-Id` header and in every Via branch (`branch=[branch]-[test_id]`). Without it, a late request from one call can match the next call's transactions and get lost.
6. Assert on the IVR's log notices for the call's test id (a UUID from `new_test_id()`), not on timing.

## Writing the pytest wrapper

- Build the command with `telephony_harness.ivr_stack.sipp_run(...)`, which gives each run its own port and Call-ID; assert on SIPp's exit code (0 means all calls succeeded) and on `ivr_events(test_id)`.
- Parametrize over IVR branches rather than copying tests.
- Mark a test that waits minutes for a limit with `@pytest.mark.slow` too: it runs with `pnpm ivr:test:sip --slow` and in the full CI tier, before a release.
- Mark anything that needs the running stack with `@pytest.mark.sip`, and place calls through the `call` fixture in `test_ivr.py`: it names the call, and so its recording, after the test, and rotates that test's recordings.
- Never listen to, read or parse `tests/telephony/recordings/` yourself. Check a call through `ivr_events(test_id)`; `test_recordings.py` compares the recordings and reports only pass or fail.
- Keys SIPp can't send (A to D, long presses) go as RFC 4733 events from the test itself: see `telephony_harness.rtp_events` and `test_dtmf_echo.py`.
- To check a return to the menu, assert on `menus(events)`: the `from=` of each menu notice, in order.
- Give every module and helper a Google-style docstring (Ruff `D` rules); pdoc builds the docs from them. Test functions are exempt, since the name says what they check.
- Never hard-code an IP. Reach Asterisk by its compose service name (`telephony_harness.ivr_stack.ASTERISK`) and let SIPp find its own address.
- The repo is mounted read-only in the test container. Write scratch files to `/tmp` or pytest's `tmp_path`, and call `wait_until_idle()` before each call so calls never overlap.

## Safety

Scenarios target only the compose stack (service `asterisk` on the private Docker network). Never aim SIPp or any scanner at a public address, including the live site, except the read-only post-deploy smoke checks defined in CI.
