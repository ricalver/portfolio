# CLAUDE.md

Map and rules for agents working in this repo. Read this first; it should save exploring. UI rules are in [AGENTS.md](AGENTS.md), architecture and decisions in [docs/](docs/).

## Layout

pnpm monorepo. The repo itself is the portfolio piece, so code, tests and history quality matter.

- `apps/web/app/`: Next.js routes (home `page.tsx`, `contact/`, `privacy/`, `terms/`, `badges/`, `api/contact/`).
- `apps/web/components/`: UI components; Vitest `*.test.tsx` files sit beside them.
- `apps/web/lib/`: site data (`site.ts`, `resume.ts`, `legal.ts`), contact validator, color helpers.
- `apps/sip-bridge/`, `voice/`: WebRTC-to-SIP bridge and sample Asterisk IVR (READMEs so far).
- `tests/e2e/`: Playwright `site/`, `contact/`, `a11y/`, `api/`, `visual/`, shared `fixtures/`.
- `tests/security/`: Playwright security suite. `tests/sip/`: pytest + SIPp (uv).
- `deploy/aws/`: CloudFormation and parameter scripts. `deploy/dmz/`: compose, Caddyfile, `deploy.sh`.
- `.github/workflows/`: `ci.yml` (path-filtered, one required `CI passed` check), `deploy.yml` (on `main`, then `@smoke`).
- `docs/adr/`: numbered decision records. `docs/local-testing.md`: every suite locally, API log settings.

## Commands

Run from the repo root. On Windows use PowerShell; `make` is optional.

```sh
pnpm install        # also installs git hooks (lefthook)
pnpm dev            # Next.js dev server on :3000
pnpm dev:docker     # same, in Docker with hot reload; design reviews happen here
pnpm check          # lint, typecheck, unit tests, build: run before saying a change is done
pnpm e2e            # Playwright against the production build (pnpm build first)
pnpm e2e:docker     # Playwright in the CI Linux image; --update-snapshots refreshes visuals
pnpm security       # security suite
pnpm py:lint        # Ruff for tests/sip
pnpm py:test        # pytest for tests/sip
```

On the owner's laptop, run Playwright with few workers (`--workers=2`): a full parallel run has frozen it.

## Rules

- **Git:** git-flow, see `.claude/skills/git-branching/`. Branch off `develop` (`feature/`, `bugfix/`, `update/`, `test/`, `doc/`, `claude/`), PR back into `develop`. One topic per commit, Conventional Commits (commitlint). Never push, commit or merge on `main` or `develop`, never force-push, never delete branches. The owner reviews and merges every PR.
- **PR text:** don't name the owner (say "the owner"), no "Requested by" line, no chat or session links.
- **Language:** American English everywhere: copy, code, branches, commits, docs, PRs.
- **Privacy:** never add the owner's email or phone. The site links GitHub and LinkedIn only.
- **TypeScript:** strict, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. `@/` maps to `apps/web/`. Every export has TSDoc; `pnpm docs:api` fails on gaps.
- **Formatting:** Prettier (100 cols, single quotes), Ruff for Python, LF line endings only.
- **Tests:** never skip, delete or weaken a failing test. Every bug fix gets a test that fails first. Playwright uses role locators, no fixed sleeps, tags `@smoke` and `@sip`.
- **Libraries over homemade code:** build UI from shadcn/ui (`apps/web/components/ui/`, add more with `pnpm dlx shadcn@latest add <name>` in `apps/web`) wherever a component fits. For anything else, reach for a popular, maintained library before writing your own, and name it to the owner when you propose it. Hand-written code needs a reason.
- **Decisions:** hosting, deploy, security boundary or tooling changes need an ADR in `docs/adr/`.
- **Boundaries:** no AWS or other external service changes without the owner's go-ahead. No `.env` or secrets in commits. Asterisk is never exposed to the internet.

## Save tokens

- Don't read these unless the task needs them: `pnpm-lock.yaml`, `tests/sip/uv.lock`, `*.png` (including `tests/e2e/__screenshots__/`), `playwright-report/`, `test-results/`, `coverage/`, `logs/`, `.next/`, `docs/api/`.
- UI work: load the `ui-essentials` skill. The full guidelines (`docs/vendor/`, `web-design-guidelines` skill) are for `/design-review` only.
- To look at a running page, load the `playwright-cli` skill instead of asking for screenshots.
- When running tests or watching CI, report the result and failures, not the full log. Use `--reporter=line` or `dot` locally when only the outcome matters.

## Claude commands

- `/review-ui`: changed UI files against `ui-essentials` and AGENTS.md.
- `/design-review`: occasional full review against the complete guidelines.
- `/new-e2e-test`, `/new-sip-scenario`: scaffold tests in the house style. `/release-notes`: notes from merged PRs.
- Agents: `qa-reviewer` (missing tests, flaky patterns), `security-reviewer` (threat model).
