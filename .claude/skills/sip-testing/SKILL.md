---
name: sip-testing
description: How to write and run SIPp scenarios with their pytest wrappers against the local Asterisk IVR. Use when adding or changing anything under tests/sip/.
---

# SIP tests with SIPp and pytest

## Layout

- `tests/sip/scenarios/*.xml`: SIPp scenario files, one behaviour each.
- `tests/sip/tests/test_*.py`: pytest modules that run scenarios through `sip_helpers.SippRun`.
- `tests/sip/pyproject.toml`: dependencies, pytest and Ruff config. Python runs through uv.

## Running

```sh
pnpm py:lint                  # Ruff lint and format check
pnpm py:test                  # all pytest tests (scenario tests need the stack)
docker compose up -d          # M2+: start the voice stack first
uv run --project tests/sip pytest tests/sip -m sip
```

## Writing a scenario

1. Start from the closest existing scenario. Keep one behaviour per file: REGISTER with auth, OPTIONS ping, INVITE to IVR branch N, bad credentials, CANCEL before answer, BYE after answer.
2. Use `[service]`, `[remote_ip]` and injection files for credentials. Never hard-code passwords in the XML; test credentials come from `compose.test.yaml`.
3. Expect specific responses (`401` then `200`, `403` for bad auth) rather than "any final response".
4. For DTMF branches, send RFC 2833 events and assert on the call duration or media the branch produces.

## Writing the pytest wrapper

- Build the command with `SippRun(...)`; assert on SIPp's exit code (0 means all calls succeeded) and parse the error trace on failure.
- Parametrize over IVR branches rather than copying tests.
- Mark anything that needs the running stack with `@pytest.mark.sip`.

## Safety

Scenarios target only the compose stack (`asterisk` on the private Docker network). Never aim SIPp or any scanner at a public address, including the live site, except the read-only post-deploy smoke checks defined in CI.
