# 0007. Run end-to-end and visual tests in the Playwright Linux image

- Status: proposed
- Date: 2026-12-15

## Context

M1a adds Playwright tests for every page on five browser projects, an axe gate and full-page visual comparisons. Screenshot pixels depend on the operating system, installed fonts and the browser build, so a baseline made on the owner's Windows laptop will not match one made in CI. Firefox is also blocked from starting on that laptop by Windows application control.

## Decision

The CI `e2e` job runs inside `mcr.microsoft.com/playwright` at the same version as `@playwright/test`. Visual specs run only on Linux; `pnpm e2e:docker` runs the whole suite locally in the same image and is the only way baselines are refreshed (`--update-snapshots`). The suite runs against the production standalone build, the server the Docker image ships, not the dev server. Retries are off.

Fonts are self-hosted from Fontsource packages rather than `next/font/google`, so builds and tests make no request to an outside service.

## Consequences

- Baselines are stable between CI and local runs, and changes to them show up in review as image diffs.
- Updating `@playwright/test` means updating the image tag in `ci.yml` and `scripts/e2e-docker.mjs` together, then refreshing baselines.
- Contributors on Windows and macOS need Docker for visual tests; functional specs still run natively with `pnpm e2e`.

## Alternatives considered

- Per-platform baselines: three sets of images to keep in step, and the Windows set would still differ from CI.
- A hosted visual service (Percy, Chromatic): adds an external service and account before the design is even signed off.
- Retries in CI: hides flakiness the suite is meant to expose.
