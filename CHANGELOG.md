# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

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

[1.0.0]: https://github.com/ricalver/portfolio/releases/tag/v1.0.0
