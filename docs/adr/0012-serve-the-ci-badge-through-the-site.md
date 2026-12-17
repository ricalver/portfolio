# 0012. Serve the CI status badge through the site

- Status: proposed
- Date: 2026-12-16

## Context

The owner wants the footer to show the repository's GitHub Actions CI badge. GitHub serves it as an SVG at `https://github.com/ricalver/portfolio/actions/workflows/ci.yml/badge.svg`. Pointing an `<img>` at that address would make every visitor's browser contact GitHub, which ADR 0009 avoided for the profile photo and the privacy notice promises not to do.

## Decision

The route `GET /badges/ci.svg` fetches the badge for `main` on the server, keeps it in Next's data cache for five minutes, and serves it with `Content-Type: image/svg+xml`, a sandboxing `Content-Security-Policy` and `nosniff`. Anything other than an SVG under 16 KB (an error, a timeout after five seconds, an HTML page) is replaced with a local "CI unknown" badge cached for one minute. The footer shows it with `<img>`, where SVG scripts never run, inside a link to the workflow's runs.

Tests never fetch the real badge: the e2e suite's `stubBadge` fixture answers `/badges/ci.svg` with a fixed SVG, so visual baselines do not change with CI results.

## Consequences

- Visitors' browsers only talk to this site; GitHub sees the server, at most every five minutes.
- The server makes outbound HTTPS requests to `github.com`, alongside `avatars.githubusercontent.com` (ADR 0009). The M1c network rules must allow both.
- The badge lags CI by up to five minutes.

## Alternatives considered

- Hotlink GitHub's badge: simplest, but tells GitHub about every visitor.
- A shields.io badge: the same privacy problem, and another third party.
- Read the run status from the GitHub API and draw the badge locally: more code and an API rate limit, for no gain over the cached SVG.
