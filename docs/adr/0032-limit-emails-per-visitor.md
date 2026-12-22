# 0032. Limit how many emails one visitor can send

- Status: proposed
- Date: 2026-12-22
- Amends: [0018](0018-send-contact-mail-through-ses.md), [0019](0019-email-broken-link-reports-from-the-404-page.md)

## Context

The contact form and the 404 page's broken-link report each have a daily cap that all visitors share (50 and 20 emails per UTC day). Nothing limited one visitor, so a single script could use up a cap and block everyone else until midnight UTC. Ignoring repeats of the same broken-link report does not help, because changing the path makes a new report.

## Decision

- **Five emails per visitor per 24 hours**, counted from the first one, for each of the two forms. The count happens before the shared cap is touched. Messages that fail validation do not count.
- **One place per form.** The contact limit is in `submitContact`, so the endpoint and the no-JavaScript form share a count.
- **A visitor is the address in `CF-Connecting-IP`**, which Cloudflare sets and the origin can trust because it only admits Cloudflare. IPv6 visitors are counted by /64 network, since one connection usually has a whole /64 to pick addresses from. `visitorOf` does this for test runs as well.
- **`rate-limiter-flexible` keeps the count in memory** and `ipaddr.js` reads the addresses.
- A refused visitor gets a 429 with `Retry-After`, and the page tells them to try again tomorrow and keeps what they typed.

## Consequences

- Using up a shared cap now takes several networks: ten for contact messages, four for reports. The caps stay as the backstop.
- People behind one shared address, such as an office, share its five messages.
- A send that fails still counts, as it does against the contact form's daily cap.
- Counts reset when the container restarts, as the caps do.
- The server holds IP addresses in memory for up to 24 hours, which the privacy notice now says.
- Without the header, as on a local server, everyone counts as one visitor. Browser and API tests send their own.

## Alternatives considered

- A Cloudflare rate limiting rule: it would live outside the repo and its tests, and count requests rather than valid messages.
