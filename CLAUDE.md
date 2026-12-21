# CLAUDE.md

Map and rules for agents working in this repo. Read this first; it should save exploring. UI rules are in [AGENTS.md](AGENTS.md), architecture and decisions in [docs/](docs/).

## Layout

pnpm monorepo. The repo itself is the portfolio piece, so code, tests and history quality matter.

- `apps/web/app/`: Next.js routes (home `page.tsx`, `contact/`, `privacy/`, `terms/`, `badges/`, `api/contact/`).
- `apps/web/components/`: UI components; Vitest `*.test.tsx` files sit beside them.
- `apps/web/lib/`: site data (`site.ts`, `resume.ts`, `legal.ts`), contact validator, color helpers.
- `apps/sip-bridge/`: WebRTC-to-SIP bridge (README so far). `apps/ivr/`: the sample IVR's dialplan, prompts and TTS script.
- `deploy/ivr/`: the Asterisk and Piper containers that run the IVR (`pnpm ivr:up`).
- `tests/e2e/`: Playwright `site/`, `contact/`, `a11y/`, `api/`, `visual/`, shared `fixtures/`.
- `tests/security/`: Playwright security suite. `tests/sip/`: pytest + SIPp, with the `sip_harness` package.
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
uv sync             # Python: one uv workspace (root pyproject.toml), one root .venv
pnpm py:lint        # Ruff for all Python
pnpm ivr:test       # pytest in the Asterisk image's test stage; ivr:test:sip for the calls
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

## BugHunter

The `claude-bughunter` plugin (elementalsouls/Claude-BugHunter) is enabled for this project, and its skills load by topic. Keep it switched off in practice:

- Don't run its commands or follow its `hunt-*`, recon or red-team skills unless the owner asks for a bug hunt in their own words, or `/release` reaches its BugHunter step. Everyday security work (the `tests/security/` suite, `security-reviewer`) doesn't use it.
- Start it only through `/bug-hunt`, which sets the scope (`.claude/bughunter/scope.md`: the local production build only), the report format and the fix rules.
- Findings go to the owner privately (git-ignored `findings/`), never into commits, PRs, issues or comments: the repo is public. The owner picks which to fix; each picked fix gets a `bugfix/*` PR with a regression test that fails first.

## Save tokens

### context-mode

The `context-mode` plugin (mksglu/context-mode) is enabled for this project. Its hooks already send big Reads, WebFetch and curl to its sandbox; follow the `ctx_*` call a hook names instead of retrying the original tool. Use it on purpose too:

- Commands with long output (`pnpm check`, `pnpm e2e`, `pnpm security`, `pnpm ivr:test`, `git log`, `gh api` JSON, `docker compose logs`): run them with `ctx_execute` or `ctx_batch` and print or search only what the task needs.
- Docs and web pages: `ctx_index` the page or file once, then `ctx_search` it. After a compaction, call `ctx_resume` before re-reading files.
- Files you will edit still go through `Read` (with a line range when the file is big), because `Edit` needs it.
- `ctx_execute` and `ctx_batch` run any code, so they still ask for permission, and the Bash deny rules in `.claude/settings.json` apply to them. Never use them to get around a rule in this file.
- If the `ctx_*` tools aren't loaded (for example, a cloud session without the plugin), carry on with the rules below; don't try to install it.

### Other rules

- Never listen to, read or parse the test-call recordings in `tests/sip/recordings/`, even if asked to check a call: they are for the owner. Check calls through the IVR log and the tests.
- Don't read these unless the task needs them: `pnpm-lock.yaml`, `uv.lock`, `*.png` (including `tests/e2e/__screenshots__/`), `playwright-report/`, `test-results/`, `coverage/`, `logs/`, `.next/`, `docs/api/`.
- UI work: load the `ui-essentials` skill. The full guidelines (`docs/vendor/`, `web-design-guidelines` skill) are for `/design-review` only.
- To look at a running page, load the `playwright-cli` skill instead of asking for screenshots.
- When running tests or watching CI, report the result and failures, not the full log. Use `--reporter=line` or `dot` locally when only the outcome matters.

## Claude commands

- `/review-ui`: changed UI files against `ui-essentials` and AGENTS.md.
- `/design-review`: occasional full review against the complete guidelines.
- `/bug-hunt`: BugHunter pass on the local build, only on the owner's request or from `/release`.
- `/release`: full suite on `develop`, BugHunter pass, then the release branch and PR.
- `/new-e2e-test`, `/new-sip-scenario`: scaffold tests in the house style. `/release-notes`: notes from merged PRs.
- Agents: `qa-reviewer` (missing tests, flaky patterns), `security-reviewer` (threat model).
