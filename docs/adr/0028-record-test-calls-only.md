# 0028. Record test calls only

- Status: accepted, amended by [0037](0037-email-recordings-of-browser-calls-to-the-owner.md)
- Date: 2026-12-21

## Context

When a SIP test fails, or passes in a way that looks wrong, the owner wants to hear the call. Recordings of real visitors would be personal data the site has no reason to keep.

## Decision

- The dialplan records a call with MixMonitor only when `IVR_RECORDINGS` names a folder and the call has a valid `X-Test-Id`. Only `compose.test.yaml` sets it, so production never records.
- A test id may hold only letters, digits, `_` and `-` (checked with `REGEX` in the dialplan). Anything else drops the id, so a caller can't choose the file path.
- Recordings land in `tests/sip/recordings/` in the checkout, git-ignored. Asterisk names each by its test id, a UUID, and the harness then puts the test's name in front, and the harness keeps the newest `IVR_RECORDINGS_KEEP` (default 3) per test. CI records too, for the recording checks, but doesn't upload the files.
- Recordings are for people. Agents never listen to or parse them (`CLAUDE.md`, and a deny rule in `.claude/settings.json`). They check calls through the IVR log.

## Consequences

- A call that fails locally can be heard without rerunning it. One that fails only in CI has to be rerun locally to be heard.
- On Linux hosts the recordings folder needs `chmod 0777`, because Asterisk's uid in the image differs from the user's.
- Turning recording on in production would need a new decision, with consent and retention rules.
