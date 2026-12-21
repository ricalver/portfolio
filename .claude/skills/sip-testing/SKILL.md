---
name: sip-testing
description: How to write and run SIPp scenarios with their pytest wrappers against the local Asterisk IVR. Use when adding or changing anything under tests/sip/.
---

# SIP tests with SIPp and pytest

## Layout

- `tests/sip/scenarios/*.xml`: SIPp scenario files, one behavior each.
- `tests/sip/tests/test_*.py`: pytest modules (a package, with `__init__.py`). Calls go through `sip_harness.ivr_stack`, which runs SIPp in its container (`compose.test.yaml`, service `sipp`) and reads the IVR's log.
- `tests/sip/sipp/Dockerfile`: the SIPp image. It joins the private network; Docker picks its address.
- `tests/sip/sip_harness/`: the `sip_harness` package (`ivr_stack`, `sip_helpers`). Tests import it absolutely: `from sip_harness.ivr_stack import sipp_run`.
- `tests/sip/pyproject.toml`: the `portfolio-sip-tests` package. pytest, Ruff and the dev tools are configured once in the root `pyproject.toml`, a uv workspace; `uv sync` installs every member, editable, into the root `.venv`. No `sys.path` or `pythonpath` tricks: if an import fails, run `uv sync`.

## Running

```sh
pnpm py:lint                  # Ruff lint, format and docstring check
pnpm py:docs                  # pdoc API docs in docs/api-python
pnpm ivr:test                 # unit tests; `sip` tests are skipped by default
pnpm ivr:up                   # start Asterisk and Piper with the test passwords
pnpm ivr:test:sip             # only the calls
```

## Writing a scenario

1. Start from the closest existing scenario. Keep one behavior per file: REGISTER with auth, OPTIONS ping, INVITE to IVR branch N, bad credentials, CANCEL before answer, BYE after answer.
2. Use `[service]`, `[remote_ip]` and injection files for credentials. Never hard-code passwords in the XML; test credentials come from `compose.test.yaml`.
3. Expect specific responses (`401` then `200`, `403` for bad auth) rather than "any final response".
4. DTMF goes as SIP INFO (`application/dtmf-relay`), which the `tester` endpoint expects. Echo() sends DTMF back, so expect an INFO from Asterisk after # in the echo branch.
5. Put `[test_id]` in the `X-Test-Id` header and in every Via branch (`branch=[branch]-[test_id]`). SIPp in a container always has pid 1, so without it a new call's requests match an old call's transactions and get lost.
6. Assert on the IVR's log notices for the call's test id, not on timing.

## Writing the pytest wrapper

- Build the command with `sip_harness.ivr_stack.sipp_run(...)`, which gives each run its own port and Call-ID; assert on SIPp's exit code (0 means all calls succeeded) and on `ivr_events(test_id)`.
- Parametrize over IVR branches rather than copying tests.
- Mark anything that needs the running stack with `@pytest.mark.sip`.
- Give every module and helper a Google-style docstring (Ruff `D` rules); pdoc builds the docs from them. Test functions are exempt, since the name says what they check.
- Never hard-code an IP. Reach Asterisk by its compose service name (`sip_harness.ivr_stack.ASTERISK`) and let SIPp find its own address.
- `docker compose` reads `COMPOSE_FILE`; unset, the helpers use `compose.yaml` plus `compose.test.yaml`.

## Safety

Scenarios target only the compose stack (service `asterisk` on the private Docker network). Never aim SIPp or any scanner at a public address, including the live site, except the read-only post-deploy smoke checks defined in CI.
