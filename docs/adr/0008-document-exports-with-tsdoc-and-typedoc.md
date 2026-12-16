# 0008. Document exports with TSDoc and enforce it with TypeDoc

- Status: proposed
- Date: 2026-12-16

## Context

The repo is a work sample that reviewers read, and the owner is using it to learn Playwright and UI testing. Code that explains itself at the point of use, and an API reference to browse, help both. Comments only stay accurate if something checks them.

## Decision

Every exported function, component, type, interface and constant in `apps/` and `tests/e2e` has a TSDoc comment, and every file opens with a `@packageDocumentation` summary. TypeDoc builds HTML docs with `pnpm docs:api` and treats an undocumented export or a broken `{@link}` as an error; CI runs it. `eslint-plugin-tsdoc` checks comment syntax. Properties of inline data literals are not required, to avoid comments that repeat the value.

## Consequences

- A new export without a comment fails CI, so docs keep up with code.
- Output goes to `docs/api`, which is ignored by git; it is a build artifact, not committed.
- TypeDoc must support the pinned TypeScript version before TypeScript can be upgraded.

## Alternatives considered

- Comments by convention only: they drift and nothing notices.
- API Extractor: built for published libraries and heavier than this repo needs.
