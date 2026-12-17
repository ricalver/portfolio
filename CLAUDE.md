# CLAUDE.md

Guidance for Claude Code (and any other agent) working in this repo. Read [AGENTS.md](AGENTS.md) for UI rules and [docs/](docs/) for architecture and decisions.

## What this repo is

A pnpm monorepo for a portfolio site (Next.js), a browser SIP phone, a sample Asterisk IVR, and the tests and CI/CD around them. The repo itself is the portfolio piece, so code quality, test quality and clear history matter as much as features.

Current milestone: **M1a Site design and tests**. The site runs locally with its tests; contact delivery (M1b) and anything on AWS or other external services (M1c) wait until the owner signs off on the design and tests.

## How to run things

All commands run from the repo root. On Windows use PowerShell; `make` is optional and not required.

```sh
pnpm install        # also installs git hooks (lefthook)
pnpm dev            # Next.js dev server on :3000
pnpm dev:docker     # same, in Docker with hot reload (compose.dev.yaml); the owner reviews design here
pnpm check          # lint, typecheck, unit tests, build: run before saying a change is done
pnpm e2e            # Playwright against the production build (run pnpm build first)
pnpm e2e:docker     # Playwright in the CI Linux image; add --update-snapshots to refresh visuals
pnpm py:lint        # Ruff for tests/sip
pnpm py:test        # pytest for tests/sip
```

## Conventions

- **TypeScript strict** everywhere, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. No `any` without a comment explaining why.
- **Imports:** `@/` maps to `apps/web/`. Use `import type` for types.
- **Docs:** every export in `apps/` and `tests/e2e` has a TSDoc comment and every file a `@packageDocumentation` summary. `pnpm docs:api` (TypeDoc) fails on gaps.
- **Formatting:** Prettier (100 cols, single quotes). Python uses Ruff format.
- **Commits:** Conventional Commits, enforced by commitlint. Scopes: `web`, `sip-bridge`, `voice`, `deploy`, `tests`, `docs`, `ci`, `claude`, `deps`, `repo`.
- **Line endings:** LF only (see `.gitattributes`). CRLF breaks shell scripts and Asterisk configs inside containers.
- **Language:** American English everywhere: site copy, code, branch names, commits, docs and PR text. The site is for an American audience.
- **Privacy:** never add the owner's email address or phone number anywhere. The site shows GitHub and LinkedIn only; contact goes through the form.
- **Decisions:** a change to hosting, deploy, security boundaries or tooling choices needs an ADR in `docs/adr/`.

## Testing rules

- **Never skip, delete or weaken a failing test to make CI pass.** Fix the code, or stop and explain.
- Every bug fix comes with a test that fails before the fix.
- Playwright: role-based locators, no fixed sleeps, fixtures over copy-paste, tag suites (`@smoke`, `@sip`). See `.claude/skills/playwright-tests/`.
- SIP tests: SIPp scenarios driven by pytest. See `.claude/skills/sip-testing/`.
- Security scans only ever target this project's own stack (the compose network or the project's own AWS account).

## Boundaries

- Agents may create and push feature branches, and open PRs into `develop` when work is ready for review. Never push to `main` or `develop`, force-push, or merge: the owner reviews and merges every PR. `.claude/settings.json` enforces this. Branch model and commands: `.claude/skills/git-branching/`.
- Do not touch AWS or other external services without the owner's go-ahead.
- Do not commit `.env` files or secrets. `gitleaks` runs in CI from M3.
- Asterisk must never be exposed to the internet; only the SIP bridge and coturn on the DMZ host may reach it.

## Useful Claude commands

- `/review-ui` audits changed UI files against the web interface guidelines.
- `/new-e2e-test`, `/new-sip-scenario` scaffold tests in the house style.
- `/release-notes` drafts notes from merged PRs.
- Agents: `qa-reviewer` (missing tests, flaky patterns), `security-reviewer` (threat model).
