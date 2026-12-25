# Call mailer

Emails the recording of each browser call to the owner when the call ends ([ADR 0037](../../../../docs/adr/0037-email-recordings-of-browser-calls-to-the-owner.md)). Asterisk records the calls into a shared volume (`extensions.conf` in [apps/ivr](../../)); this container sends each finished file as a WAV attachment and deletes it once the mail server has accepted it.

- `mailer.py`: finds finished recordings, builds the email, sends it.
- `__main__.py`: reads the settings and runs it.
- `tests/telephony/call_mailer/`: unit tests against an SMTP server in the test process (`pnpm ivr:test`).

`tests/telephony/call_mailer/test_call_emails.py` checks the whole path: a call through the SIP bridge, and its recording in the inbox.

## Try it

```sh
pnpm ivr:up
```

Call from the browser phone, hang up, and open the test inbox at <http://localhost:8025>. The email arrives within a few seconds, and the recording plays from there. `docker compose logs call-mailer` lists what was sent.

## Send to a real inbox

Put these in `.env` at the repo root, which is git-ignored, and run `pnpm ivr:up` again. For Amazon SES they are its SMTP credentials and a sender at a verified domain.

```sh
CALL_MAIL_TO=you@example.com
CALL_MAIL_FROM=calls@example.com
CALL_MAIL_SMTP_HOST=email-smtp.us-east-2.amazonaws.com
CALL_MAIL_SMTP_PORT=587
CALL_MAIL_SMTP_USER=...
CALL_MAIL_SMTP_PASSWORD='...'
```

Every browser call is then emailed, also those the tests place. Take the lines out before `pnpm ivr:test:sip`, whose email test reads Mailpit.

## Environment variables

| Variable                  | Default in compose      | What it is                                                                                   |
| ------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| `CALL_MAIL_FOLDER`        | `/var/spool/calls`      | The folder Asterisk records browser calls into (`IVR_CALL_RECORDINGS` in Asterisk)           |
| `CALL_MAIL_TO`            | `owner@portfolio.test`  | Who gets the recordings                                                                      |
| `CALL_MAIL_FROM`          | `ivr@portfolio.test`    | The sender                                                                                   |
| `CALL_MAIL_SMTP_HOST`     | `mailpit`               | The mail server                                                                              |
| `CALL_MAIL_SMTP_PORT`     | `1025`                  | Its port; 587 when run outside compose                                                       |
| `CALL_MAIL_SMTP_USER`     | unset                   | User name. Set: sign in, over STARTTLS only. Unset: send without TLS or a sign-in            |
| `CALL_MAIL_SMTP_PASSWORD` | unset                   | Password; required with a user name                                                          |
| `CALL_MAIL_DAILY_LIMIT`   | unset (`1000` in tests) | Emails per UTC day; recordings past it are deleted unsent. Unset: `daily_limit` in `ivr.ini` |
