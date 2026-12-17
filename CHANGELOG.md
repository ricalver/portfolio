# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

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

[1.1.0]: https://github.com/ricalver/portfolio/releases/tag/v1.1.0
[1.0.0]: https://github.com/ricalver/portfolio/releases/tag/v1.0.0
