# 0005. Drive SIP tests with SIPp and pytest

- Status: accepted
- Date: 2026-12-15

## Context

SIP behaviour (REGISTER with auth, INVITE to each IVR branch, CANCEL, bad auth, malformed messages) is best exercised with SIPp scenarios. Something has to start them, check results and report in CI.

## Decision

SIPp scenarios live in `tests/sip/` and are driven by pytest. Python is managed with uv; Ruff lints and formats it. Browser-side call tests stay in Playwright.

## Consequences

- Shows a second language alongside TypeScript, matching real-world QA stacks.
- pytest fixtures and parametrization keep one scenario per IVR branch short.
- CI needs a uv setup step, which is cached and fast.
