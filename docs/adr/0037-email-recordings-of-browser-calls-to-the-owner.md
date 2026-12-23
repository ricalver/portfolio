# 0037. Email recordings of browser calls to the owner

- Status: accepted
- Date: 2026-12-23
- Amends: [0028](0028-record-test-calls-only.md)

## Context

The owner wants to hear every call visitors place from the browser phone. ADR 0028 records test calls only, and asks for a new decision, with consent and retention rules, before anything else is recorded.

## Decision

- **Every call on the `browser` endpoint is recorded**, whatever headers it carries. The dialplan starts a MixMonitor for it when `IVR_CALL_RECORDINGS` names a folder. ADR 0028's test recordings are unchanged and separate.
- **A `call-mailer` container sends it.** Asterisk writes a hidden file and renames it when the call ends, so the mailer never sees half a recording. The mailer (`apps/call-mailer`, Python's standard library only) sends it as a WAV attachment. A call lasts 3 minutes at most, which is about 3 MB.
- **The two containers share a volume and nothing else.** The mailer is not on Asterisk's network, and Asterisk never holds mail settings. A mail problem can't affect a call.
- **Plain SMTP, set by environment variables.** Locally and in CI it goes to Mailpit, a test inbox bound to `127.0.0.1:8025`. With a user name set, the mailer signs in, and only over TLS, so the same code can send through Amazon SES's SMTP address.
- **Consent:** the privacy and terms pages say calls are recorded.
- **Retention:** a recording is deleted as soon as the mail server accepts it. One that can't be sent is tried again every minute and deleted after 7 days.
- **Daily limit:** 50 emails per UTC day (`CALL_MAIL_DAILY_LIMIT`), as for contact mail (ADR 0018). Past it, recordings are deleted unsent and logged, so a flood of calls can't fill the inbox or the disk.

## Consequences

- The recordings live on in the owner's inbox, and deleting them there is up to the owner.
- A crash between sending and deleting sends the same recording twice.
- The daily count starts over when the container restarts.
- For M3, the Asterisk host has no route to the internet, so it needs a way to reach SES, and a choice between an SMTP credential and the instance role that ADR 0018 uses.
