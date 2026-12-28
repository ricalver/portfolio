# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.2.4] - 2026-12-27

### Security

- **AWS access:** the web container has its own AWS role, which can only send mail from the site's domain, with credentials that last an hour. It no longer uses the server's role (ADR 0045).

## [1.2.3] - 2026-12-22

### Fixed

- **Origin access:** a deploy stops, and the live site keeps running, if the stored CA for Cloudflare's client certificate can't be read. In 1.2.2 a damaged copy took the site down until it was rolled back.

## [1.2.2] - 2026-12-22

### Security

- **Origin access:** the web server accepts only connections that present Cloudflare's client certificate for this site (Authenticated Origin Pulls), so requests sent through another Cloudflare account are refused (ADR 0034).

## [1.2.1] - 2026-12-20

### Fixed

- **Profile photo:** the image service accepts only the photo address the site uses, so made-up variants of it are no longer fetched and resized.
- **Test runs:** the server keeps every listed run's results in memory and limits how often it reads old results from GitHub, so browsing past runs can't use up its GitHub allowance and stop visitor runs.
- **Run addresses:** a run address with a broken escape, such as a lone `%`, gets a 400 instead of a server error.

### Changed

- **Setup docs:** the AWS guide covers contact email setup and troubleshooting, and `.env.example` matches the contact settings the server reads.
- **Agent setup:** agents use the context-mode plugin to keep long tool output out of their context (ADR 0023).

## [1.2.0] - 2026-12-20

### Added

- **Test me!:** the new `/tests` page lets visitors pick Playwright tests and browsers, run them on GitHub Actions against the live version's code, and read each test's result and code. It also charts every past run (ADR 0022).
- **Broken-link reports:** one press on the 404 page tells the owner about a broken link, with nothing to type (ADR 0019).
- **Past projects:** nine earlier projects join the Projects section, now a two-column grid.
- **Crawler files:** the site serves `robots.txt`, `sitemap.xml` and `llms.txt`.

### Changed

- **Hero:** a new headline, tagline and summary, three numbers from the resume, and buttons to get in touch or download the resume.
- **Components:** buttons, the contact form, the share menu, the color panel and status badges are built with shadcn/ui and Tailwind CSS (ADR 0021).
- **Copy and resume:** tighter wording across the site, the Voxeo integration testing added to Experience, and a refreshed resume PDF.
- **Privacy notice:** explains what happens when a visitor runs tests.
- **CI:** pull requests run a quick set of checks, and the full suite runs once before each release (ADR 0017). Logs are shorter, and every run keeps its test results for the `/tests` page.
- **Agent setup:** a shorter repo map, a brief UI checklist, a page-viewing skill, and commands that cut releases and look for bugs before them.

### Fixed

- **Contact form:** messages are now emailed to the owner, and the form says so when one could not be sent (ADR 0018).
- **Color panel:** it fits phone screens and scrolls when the screen is short.

## [1.1.0] - 2026-12-17

### Added

- **Resume download:** the contact page has a Download resume (PDF) button. The PDF leaves out the email address, phone number and the entries the site doesn't show, and a unit test reads it to keep them out.
- **Profile links:** GitHub and LinkedIn marks sit beside the hero button, and the contact page links both profiles.
- **Security tests:** probes for `.env`, git and credential files, crafted server action and Flight payloads, image optimizer sources, and source maps or path traversal under `/_next/static`.

### Changed

- **Copy:** a new hero headline and pronoun-free intro, an Experience intro that leads with results, a shorter call-flow caption, and tighter bullets in American spelling.
- **Layout:** the header holds Experience and Projects only. The hero has a single "Hiring? Let's talk" button, and the footer links Contact only. The contact page is titled "Let's talk".
- **Projects:** only finished work is listed. The planned cards are gone.
- **Look:** new navy dark-mode defaults, and the glow's radius defaults to 80%.
- **CI:** lint runs in its own job, PRs skip heavy jobs they don't affect, and a single `CI passed` check gates merges (ADR 0016). API calls are logged as compact lines.

### Fixed

- **Deploy:** the deploy role trusts GitHub's immutable OIDC subject, and the smoke tests get the site URL from the deploy job.
- **Site:** `/favicon.ico` is served, the image service only serves the photo's two sizes, and picking one end of the backdrop no longer moves the other.

## [1.0.0] - 2026-12-17

The first release: the portfolio site, its test suite and the AWS environment it runs in.

### Added

- **Site:** home page with the GitHub profile photo, experience timeline and projects revealed on scroll, and a contact page.
- **Look and feel:** sticky header, light and dark mode, a radial gradient backdrop with faint grid lines, background and text color pickers with contrast-safe choices, a draggable glow with a radius slider, and share links for a picked theme.
- **Contact form:** checks fields as the visitor types, posts JSON to a validated `/api/contact` endpoint that refuses HTML and injection payloads, and takes an optional job posting link. Delivery is still a stub, so messages are not sent yet.
- **Footer and legal:** links, repo icon, a CI status badge served through the site, and terms of use and privacy notice pages.
- **Tests and CI:** unit, end-to-end, accessibility, visual and security tests with Playwright, Python SIP test scaffolding, and linting for code, Markdown, workflows, Dockerfiles, shell and CloudFormation.
- **Deploys:** every merge to `main` builds an arm64 image on GHCR and, after approval in the `production` environment, deploys it to the DMZ host through Systems Manager, behind Caddy with the Cloudflare origin certificate. `@smoke` tests then run against the live site.
- **AWS:** a CloudFormation stack for the environment, plus scripts that deploy the stack and store its secrets in Parameter Store. The site sits behind Cloudflare with an origin certificate.
- **Agent setup:** a git-flow branching skill and repo rules for Claude Code.

[1.2.4]: https://github.com/ricalver/portfolio/releases/tag/v1.2.4
[1.2.3]: https://github.com/ricalver/portfolio/releases/tag/v1.2.3
[1.2.2]: https://github.com/ricalver/portfolio/releases/tag/v1.2.2
[1.2.1]: https://github.com/ricalver/portfolio/releases/tag/v1.2.1
[1.2.0]: https://github.com/ricalver/portfolio/releases/tag/v1.2.0
[1.1.0]: https://github.com/ricalver/portfolio/releases/tag/v1.1.0
[1.0.0]: https://github.com/ricalver/portfolio/releases/tag/v1.0.0
