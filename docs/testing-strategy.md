# Testing strategy

Status: v1.2.1. The unit, API, UI end-to-end, accessibility, visual and web security layers are built; the voice, scanner, supply chain and performance layers fill in as their milestones land.

The test suite is the centerpiece of this repo. Each layer exists to catch a class of bug the layers below it cannot.

| Layer           | Tools                                  | Catches                                                    | Milestone |
| --------------- | -------------------------------------- | ---------------------------------------------------------- | --------- |
| Unit (frontend) | Vitest, React Testing Library          | Component logic, SIP client state machine, form validation | M0, M1    |
| Unit (backend)  | Vitest                                 | API routes: credentials, rate limiter, contact handler     | M1        |
| API contract    | Vitest or Playwright request           | Status codes, schemas, error shapes                        | M1        |
| UI end to end   | Playwright (Chromium, Firefox, WebKit) | Navigation, links, contact form paths, mobile viewports    | M1        |
| Accessibility   | `@axe-core/playwright`                 | Zero serious violations on every page                      | M1        |
| Visual          | Playwright screenshots                 | Layout regressions on key pages                            | M1        |
| WebRTC call     | Playwright, Chromium and Firefox       | Speak and press menu choices, FFT of the audio, hang up    | M2        |
| SIP             | SIPp driven by pytest                  | REGISTER, OPTIONS, INVITE per branch, bad auth, CANCEL     | M2        |
| Asterisk config | `asterisk -rx` checks                  | Dialplan loads, endpoints present, no warnings             | M2        |
| Security (web)  | OWASP ZAP baseline, header tests       | CSP, HSTS, cookies, open redirects, rate limits            | M3        |
| Security (SIP)  | SIP scans, malformed SIPp messages     | Token checks, flood limits, coturn lockdown, no exposure   | M3        |
| Supply chain    | CodeQL, Trivy, gitleaks, dep review    | Known CVEs, leaked secrets, risky dependencies             | M3        |
| Performance     | Lighthouse CI, k6, SIPp load           | Page budgets, concurrent call capacity                     | M4        |

## What runs today

| Layer         | Where                                 | What it checks                                                                                                                                     |
| ------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit          | `tests/web/**/*.test.ts(x)`           | Contact schema limits and trimming, server action paths, form focus and errors, resume data and PDF, test-run browsing                             |
| API           | `tests/e2e/api`                       | Contact, broken-link and test-run endpoints, crawler files, static assets                                                                          |
| UI end to end | `tests/e2e/site`, `tests/e2e/contact` | Titles, one h1, the repo link in the footer, navigation, 404, skip link, form with and without JavaScript                                          |
| Browser calls | `tests/e2e/call`                      | Real calls to Asterisk through the bridge and relay: a spoken choice, echoed tones by FFT, keypad digits, hang-up, no relay                        |
| Security      | `tests/security`                      | Contact endpoint fed the naughty strings list; scanner probes for `.env`, git and credential files, server actions, `/_next/image` and source maps |
| Privacy       | `tests/e2e/site/privacy.spec.ts`      | No email address, phone number, `mailto:` or `tel:` link on any page                                                                               |
| Accessibility | `tests/e2e/a11y`                      | axe, WCAG 2.2 AA tags, zero serious or critical violations, light and dark, form error state                                                       |
| Code scanning | `.github/workflows/codeql.yml`        | CodeQL queries for security problems in the TypeScript, JavaScript, Python and workflow files, on every PR into `develop` and `main` and weekly    |
| Secrets       | `.gitleaks.toml`                      | GitLeaks on the staged files before each commit, and on the branch's history in CI                                                                 |
| Visual        | `tests/e2e/visual`                    | Full-page screenshots of every page, light and dark, desktop and phone                                                                             |

Functional specs run on Chromium, Firefox, WebKit, a Pixel 7 and an iPhone 15. Visual specs run on Linux only, in the official Playwright image, so baselines match between CI and `pnpm e2e:docker`.

PRs run a quick tier: unit tests, `@smoke` on Chromium and the specs the PR changed. The full suite, on every browser with visual and security tests, runs before each release through the `/release` command, or on any branch with `gh workflow run ci.yml --ref <branch>` (ADR 0017).

## Rules

- Never skip or weaken a failing test to get a green build.
- No fixed sleeps. Wait on state, not time.
- Scans only ever target this project's own stack.
