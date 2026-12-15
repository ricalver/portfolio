# Testing strategy

Status: skeleton for M0. Each layer is filled in as it is built.

The test suite is the centrepiece of this repo. Each layer exists to catch a class of bug the layers below it cannot.

| Layer           | Tools                                  | Catches                                                    | Milestone |
| --------------- | -------------------------------------- | ---------------------------------------------------------- | --------- |
| Unit (frontend) | Vitest, React Testing Library          | Component logic, SIP client state machine, form validation | M0, M1    |
| Unit (backend)  | Vitest                                 | API routes: credentials, rate limiter, contact handler     | M1        |
| API contract    | Vitest or Playwright request           | Status codes, schemas, error shapes                        | M1        |
| UI end to end   | Playwright (Chromium, Firefox, WebKit) | Navigation, links, contact form paths, mobile viewports    | M1        |
| Accessibility   | `@axe-core/playwright`                 | Zero serious violations on every page                      | M1        |
| Visual          | Playwright screenshots                 | Layout regressions on key pages                            | M1        |
| WebRTC call     | Playwright, Chromium fake media        | Place a call, hear the IVR, send DTMF, hang up             | M2        |
| SIP             | SIPp driven by pytest                  | REGISTER, OPTIONS, INVITE per branch, bad auth, CANCEL     | M2        |
| Asterisk config | `asterisk -rx` checks                  | Dialplan loads, endpoints present, no warnings             | M2        |
| Security (web)  | OWASP ZAP baseline, header tests       | CSP, HSTS, cookies, open redirects, rate limits            | M3        |
| Security (SIP)  | SIP scans, malformed SIPp messages     | Token checks, flood limits, coturn lockdown, no exposure   | M3        |
| Supply chain    | CodeQL, Trivy, gitleaks, dep review    | Known CVEs, leaked secrets, risky dependencies             | M3        |
| Performance     | Lighthouse CI, k6, SIPp load           | Page budgets, concurrent call capacity                     | M4        |

## Rules

- Never skip or weaken a failing test to get a green build.
- No fixed sleeps. Wait on state, not time.
- Scans only ever target this project's own stack.
