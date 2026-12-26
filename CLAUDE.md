# CLAUDE.md

Map and rules for agents working in this repo. Read this first; it should save exploring. UI rules are in [AGENTS.md](AGENTS.md), architecture and decisions in [docs/](docs/).

## Layout

pnpm monorepo. The repo itself is the portfolio piece, so code, tests and history quality matter.

- `apps/web/app/`: Next.js routes (home `page.tsx`, `contact/`, `tests/`, `privacy/`, `terms/`, `badges/`, `api/contact/`, `api/broken-link/`, `api/test-runs/`).
- `apps/web/components/`: `ui/` (vendored shadcn/ui), `layout/` (header, footer, page-wide behavior), `features/<name>/` (one page area each, such as `contact/`, `test-lab/`), `shared/` (used by several).
- `apps/web/apps/`: apps inside the site that could stand alone, such as `sip-phone/`, the browser phone.
- `apps/web/lib/`: site data (`site.ts`, `resume.ts`, `legal.ts`), `contact/`, `broken-link/`, `test-runs/` (GitHub Actions client), color helpers.
- `apps/sip-bridge/`: the browsers' SIP WebSocket into Asterisk; checks call tokens from `api/voice/token/`. `apps/ivr/`: the sample IVR's dialplan, prompts and speech scripts (Piper speaks, Vosk listens). Its own small apps are in `call_apps/`, such as `call_mailer/`, which emails browser call recordings to the owner (Mailpit locally, <http://localhost:8025>).
- `config/`: the package `@portfolio/config`, with the voice settings that several apps and the tests share.
- `deploy/ivr/`: the Asterisk, Piper and Vosk containers that run the IVR (`pnpm ivr:up`).
- `tests/e2e/`: Playwright `site/`, `contact/`, `call/`, `a11y/`, `api/`, `visual/`, shared `fixtures/`.
- `tests/web/`: Vitest unit tests of the site, in folders that mirror `apps/web/`.
- `tests/security/`: Playwright security suite. `tests/telephony/`: the voice tests by topic (`sip/`, `ivr/`, `tts/`, `asr/`, `bridge/`, `token/`, `turn/`, `phone-ui/`, `call_mailer/`): pytest + SIPp with the `telephony_harness` package, and Vitest for the bridge and the phone.
- `deploy/aws/`: CloudFormation and parameter scripts. `deploy/dmz/`: compose, Caddyfile, `deploy.sh`.
- `.github/workflows/`: `ci.yml` (path-filtered, one required `CI passed` check), `deploy.yml` (on `main`, then `@smoke`), `visitor-tests.yml` (runs started from `/tests`). `ci.yml`'s `results` job joins the Playwright and telephony results for that page.
- `docs/adr/`: short decision records, grouped by topic. Look up "ADR NNNN" in its `README.md` and read only that section. `docs/local-testing.md`: every suite locally, API log settings.

## Commands

Run from the repo root. On Windows use PowerShell; `make` is optional.

```sh
pnpm install        # also installs git hooks (lefthook)
pnpm dev            # Next.js dev server on :3000
pnpm dev:docker     # same, in Docker with hot reload; design reviews happen here
pnpm check          # lint, typecheck, unit tests, build: run before saying a change is done
pnpm e2e            # Playwright against the production build (pnpm build first)
pnpm e2e:docker     # Playwright in the CI Linux image; --update-snapshots refreshes visuals
pnpm e2e:call       # browser phone calls to the IVR, after pnpm call:up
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
- **TypeScript:** strict, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. `@/` maps to `apps/web/`. No import starts with `..`: import by `@/` in the site and by the package's name elsewhere (`@portfolio/config/voice`, `@portfolio/e2e/fixtures`); ESLint checks it. Every export has TSDoc; `pnpm docs:api` fails on gaps.
- **Formatting:** Prettier (100 cols, single quotes), Ruff for Python, LF line endings only.
- **Tests:** all of them live in `tests/`, never beside the code. Never skip, delete or weaken a failing test. Every bug fix gets a test that fails first. Playwright uses role locators, no fixed sleeps, tags `@smoke` and `@sip`.
- **Libraries over homemade code:** build UI from shadcn/ui (`apps/web/components/ui/`, add more with `pnpm dlx shadcn@latest add <name>` in `apps/web`) wherever a component fits. For anything else, reach for a popular, maintained library before writing your own, and name it to the owner when you propose it. Hand-written code needs a reason.
- **Decisions:** hosting, deploy, security boundary or tooling changes update the records in `docs/adr/` (its `README.md` says how).
- **Boundaries:** no AWS or other external service changes without the owner's go-ahead. No `.env` or secrets in commits. Asterisk is never exposed to the internet.

## BugHunter

The `claude-bughunter` plugin is enabled, and its skills load by topic. Don't run its commands or follow its `hunt-*`, recon or red-team skills unless the owner asks for a bug hunt in their own words, or `/release` reaches its BugHunter step. Then start it only through `/bug-hunt`, which sets the scope, report and fix rules (ADR 0020). Findings stay private in the git-ignored `findings/`, never in commits, PRs, issues or comments: the repo is public.

## Save tokens

### context-mode

The `context-mode` plugin is enabled (ADR 0023). When a hook names a `ctx_*` call, make that call instead of retrying the tool. Run commands with long output (`pnpm check`, `pnpm e2e`, `pnpm security`, `pnpm ivr:test`, `git log`, `gh api` JSON, `docker compose logs`) with `ctx_execute` and print only what the task needs. Files you will edit still go through `Read`, with a line range when big. The Bash deny rules apply to `ctx_*` too; never use them to get around a rule here. If the tools aren't loaded, carry on without them.

### Other rules

- Never listen to, read or parse the test-call recordings in `tests/telephony/recordings/`, even if asked to check a call: they are for the owner. Check calls through the IVR log and the tests (the FFT comparison in `test_recordings.py` may read them, and reports only pass or fail).
- Don't read these unless the task needs them: `pnpm-lock.yaml`, `uv.lock`, `*.png` (including `tests/e2e/__screenshots__/`), `playwright-report/`, `test-results/`, `coverage/`, `logs/`, `.next/`, `docs/api/`.
- UI work: load the `ui-essentials` skill. The `web-design-guidelines` skill is for `/design-review`, and for its short design brief before a new or restyled surface. Load no other design skill; `shadcn` is only for its components.
- To look at a running page, load the `playwright-cli` skill instead of asking for screenshots.
- When running tests or watching CI, report the result and failures, not the full log. Use `--reporter=line` or `dot` locally when only the outcome matters.

## Claude commands

`/review-ui` (everyday) and `/design-review` (occasional, full guidelines) for UI. `/release` runs the full suite and a BugHunter pass, then cuts the release branch. `/new-e2e-test`, `/new-sip-scenario` and `/release-notes` scaffold tests and notes. Agents: `qa-reviewer` and `security-reviewer`.
