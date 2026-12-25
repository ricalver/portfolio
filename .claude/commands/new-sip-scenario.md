---
description: Scaffold a SIPp scenario and its pytest wrapper
argument-hint: '<behavior, e.g. "INVITE to branch 2 reads back DTMF">'
---

Create a SIP test for: $ARGUMENTS

Follow `.claude/skills/sip-testing/SKILL.md`. In short:

1. Add the scenario XML under `tests/telephony/sip/scenarios/<name>.xml`. Start from the closest existing scenario.
2. Add or extend a pytest module under `tests/telephony/<topic>/` that runs it through `SippRun` and asserts on the exit code and the expected SIP responses.
3. Mark tests that need the voice stack with `@pytest.mark.sip`.
4. Target only the local compose stack (`asterisk` on the private network). Never point a scenario at a public address.
5. Run `pnpm py:lint` and the new test, and report the result.
