# 0018. Send contact mail through Amazon SES

- Status: proposed
- Date: 2026-12-19
- Amends: [0011](0011-contact-endpoint-and-validator.md)

## Context

ADR 0011 left contact delivery as a stub that accepted a valid message and dropped it, so the live form thanked visitors for messages that never reached the owner. The AWS side it waited on is now in place: the SES domain identity, the instance role's `ses:SendEmail` permission, IMDSv2 with a hop limit of 2 for containers, and the `contact-to` and `contact-from` parameters.

## Decision

- **SES v2 `SendEmail`** from the web container, with the instance role's credentials. No SMTP user or access key is stored.
- **The status follows SES's answer.** A send counts only when SES returns a message ID. Any SES error (sandbox recipient not verified, throttling, missing permission) makes the endpoint answer 500 and the form say the message did not send. The error is logged by name only.
- **Fixed addresses.** To and From come from Parameter Store through `.env` (`CONTACT_TO`, `CONTACT_FROM`); the visitor's address goes only in Reply-To. The email is text/plain with a UTF-8 subject, and the adapter refuses line breaks in the name or address as a backstop to validation.
- **Daily cap.** At most 50 sends per UTC day per server process; past that, sends fail.
- **Fail closed.** A production server with no addresses fails every send instead of dropping it. Local runs (`next dev`) and the Playwright suites (`CONTACT_DELIVERY=drop`) drop messages and never send email.

## Consequences

- While the account is in the SES sandbox, `CONTACT_TO` must be a verified identity; `put-parameters.sh` starts that verification.
- The daily cap resets when the container restarts. The per-visitor limit is in ADR 0032; a honeypot and time-to-submit check (threat model) are still to come.
- One more runtime dependency, `@aws-sdk/client-sesv2`.

## Alternatives considered

- SMTP with SES SMTP credentials: a long-lived secret to store and rotate, for no gain over the API with the instance role.
- Reading the addresses from Parameter Store in the app at run time: needs an SSM client in the app; `deploy.sh` already reads Parameter Store.
