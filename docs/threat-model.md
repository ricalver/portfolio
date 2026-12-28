# Threat model

Status: covers the live site. The SIP, TURN and call rows are planned controls until M2 and M3, and Trivy, gitleaks and dependency review are not in CI yet (CodeQL and Dependabot are). The full model is written in M3 and M4; the `security-reviewer` agent checks changes against it.

## Assets

- The owner's inbox (via the contact form) and SES sending reputation.
- The Asterisk host and the AWS account bill.
- The repo's supply chain and deploy role.

## Main threats and controls

| Threat                      | Control                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Contact form spam           | Honeypot, minimum time-to-submit, per-visitor limit, link filter; Turnstile if needed  |
| SIP scanning and toll fraud | Asterisk has no public IP; bridge allows only the demo apps' extensions; no PSTN trunk |
| Bypassing Cloudflare        | Port 443 takes Cloudflare's IPs only; Caddy requires our zone's client certificate     |
| Open TURN relay             | coturn `allowed-peer-ip` locked to Asterisk; 5-minute HMAC credentials (ADR 0031)      |
| Phone used to reach others  | Typed addresses go browser to `wss://` host directly; bridge, Asterisk, relay refuse   |
| Bridge copy leaks or floods | Opt-in; only its rebuild of the browser's own frames and status codes; one per frame   |
| App-leg summary leaks       | Browser callers only; fixed words, Asterisk's times and DIALSTATUS; two per call       |
| Calls pushed to browsers    | One callback per app call, to its own connection by random id, in time (ADR 0044)      |
| Call abuse and cost         | Short-lived tokens, per-IP rate limit, 3-minute cap, concurrency limit                 |
| Call recordings leaked      | Deleted once emailed, or after 7 days; mailer not on Asterisk's network; TLS sign-in   |
| Inbox flooded by calls      | At most 50 call emails a day, on top of the call limits (ADR 0037)                     |
| Leaked credentials          | OIDC deploys, no stored AWS keys, gitleaks in CI                                       |
| Vulnerable dependencies     | Dependabot, dependency review, Trivy, CodeQL                                           |
| Contact endpoint DoS        | JSON only, 32 KB body read in pieces, same limit on the server action                  |
| Cross-site posts (CSRF)     | Origin host must match Host; `Sec-Fetch-Site: cross-site` refused; JSON content type   |
| Phishing via the job link   | http(s) and a real domain only; shown as unverified text; never fetched by the server  |
| Visitor test runs abused    | Known test ids only; one at a time, 20 a day; token limited to Actions on this repo    |
| Personal data in logs       | Delivery errors logged by name only; no message, address or link in logs               |
| Secrets in public CI logs   | GitLeaks before commits and in CI; results scrubbed; account number masked (ADR 0047)  |
| Framing, injected scripts   | `X-Frame-Options: DENY`; Content-Security-Policy, Report-Only for now (ADR 0033)       |

## Contact form: done and still open

SES sending is on (ADR 0018). Done from the list below: fixed recipient and From, Reply-To only for the visitor, an encoded Subject, a CR/LF check in the adapter, text/plain, a per-visitor limit (ADR 0032) and a global daily send cap. Still to do: the honeypot, time-to-submit and link filter, and the submission log decision. A review on 2026-12-16 listed:

- Spam and abuse controls on the shared `submitContact` path (both entry points): honeypot, minimum time-to-submit, per-IP rate limit keyed on the client address Caddy sets, a link filter, and a global daily send cap.
- Fixed recipient and From; the visitor's address only in Reply-To, built with the mail library's address type; a fixed or encoded Subject; a CR/LF check in the adapter as well.
- The email sent as text/plain, or every field HTML-escaped: the HTML-tag check is a filter, not an encoder.
- The job link shown as visible, unverified text with its punycode host; never fetched or previewed by the server.
- A decision on what the submission log keeps and for how long.
