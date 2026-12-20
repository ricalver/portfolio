# 0019. Email broken-link reports from the 404 page

- Status: proposed
- Date: 2026-12-19
- Builds on: [0018](0018-send-contact-mail-through-ses.md)

## Context

The 404 page's "Tell me about a broken link" opened the contact form, so a visitor had to type out the address they tried. Most will not bother, and the owner never hears about the link. The owner's email address stays private, so a `mailto:` link is not an option.

## Decision

- **One press sends the report.** The 404 page posts the missing path and query (never the `#` fragment, which browsers do not send to servers) and `document.referrer` to a new endpoint, `POST /api/broken-link`. The visitor types nothing and no visitor details are sent.
- **Same request checks as the contact endpoint** (same site, JSON only, small body, one object), now shared in `lib/http.ts`. The path must start with a single `/`, the referrer must be empty or http(s), both at most 2,048 characters with no controls, spaces, quotes or angle brackets, so nothing can add an email header or markup.
- **Same SES setup as contact mail.** The same `CONTACT_TO`, `CONTACT_FROM` and fail-closed rules (`mailModeFromEnv`), a plain-text email, and no Reply-To.
- **Flood limits.** The same path and referrer are emailed once per UTC day, and at most 20 report emails go out per UTC day per server process, apart from the contact form's 50.
- **Progressive enhancement.** Before JavaScript runs, the control is the old link to the contact form, so it is never a dead button.

## Consequences

- A second public endpoint that sends email. The privacy notice now describes the report.
- The Playwright suites drop reports (`CONTACT_DELIVERY=drop`), and the report test is not tagged `@smoke`, so a smoke run against the live site never emails the owner.
- Caps reset when the container restarts, as for contact mail.

## Alternatives considered

- `mailto:` link: would reveal the owner's address and depends on a mail app being set up.
- Logging 404s on the server and reading the log: no extra endpoint, but nobody reads the log, and it cannot tell a broken link from a typed-in guess or a scanner.
- Prefilling the contact form with the address: still asks the visitor for a name, email and message.
