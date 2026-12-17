# 0017. Run the full test suite once per release, not on every PR

- Status: accepted
- Date: 2026-12-17
- Amends: [0016](0016-skip-unaffected-ci-jobs-and-require-one-check.md)

## Context

After ADR 0016, every PR that touched app or test code still ran Playwright on five browsers and devices plus the visual and security tests, and every push to `develop` ran it all again. That is slow for small changes, and the same commits were tested twice before the release PR tested them a third time.

## Decision

CI has three tiers, picked by the `changes` job in `ci.yml`:

- **Quick**, for PRs into `develop`, hotfix PRs and pushes to `main`: lint, typecheck, unit tests, build, Python, the image build, Playwright `@smoke` on Chromium, and `--only-changed` for the spec files the PR touched (and the specs that import a changed fixture), on Chromium, the API project and the visual projects. Security tests run when the API, Next config, Dockerfile, deploy files or the security specs changed. ADR 0016's path filter still skips jobs a PR doesn't affect.
- **Full**, for manual runs (`workflow_dispatch`): every project, every browser, visual and security tests. It runs on whatever branch is dispatched.
- **Lint only**, for release PRs (`release/*` into `main`).

The `/release` Claude command dispatches the full suite on `develop`'s HEAD, waits for it to pass, then cuts `release/x.y.z` from that exact commit and opens the release PR with a link to the passing run. Pushes to `develop` no longer run CI, because each merge was tested on its PR. `CI passed` still reports in every tier, so the ruleset needs no change.

## Consequences

- A bug only another browser, a visual diff or an unchanged spec would catch shows up at release time instead of on its PR. At this repo's pace that is a fair trade.
- App-only changes (no spec touched) are checked by unit tests and `@smoke` until the release run. Anyone can run the full suite on a branch early: "Run workflow" in Actions, or `gh workflow run ci.yml --ref <branch>`.
- A release PR's checks are lint only, so the release PR must link the full run it was cut from. A fix pushed to a release branch needs a new full run on that branch before merging.
- The README badge follows pushes to `main`, which run the quick tier.

## Alternatives considered

- A `full-suite` PR label: works, but adds a second way to do what a manual run already does.
- A nightly full run on `develop`: catches problems sooner but spends runner time on days with no changes.
- Full suite on release PRs: tests the same code a third time and makes cutting a release slower.
