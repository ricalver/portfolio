---
description: Hunt for bugs with the claude-bughunter plugin against this project's own local stack, then report findings to the owner
argument-hint: '[focus, such as "contact form" or "headers"; default: the whole site]'
---

Run a BugHunter pass, focused on `$ARGUMENTS` if given. Only start this when the owner asks for it in their own words, or from step 3 of `/release`. Read the "BugHunter" section of `CLAUDE.md` first.

The `claude-bughunter` plugin (elementalsouls/Claude-BugHunter) is enabled for this project. Its commands are namespaced, such as `/claude-bughunter:hunt`. It is built for bug bounty and red-team work, so most of it doesn't apply here: no recon, subdomain enumeration, OSINT, HackerOne, Burp or red-team chains. Use only the web app `hunt-*` skills that fit this stack (Next.js, React, a JSON API route, Node) and its triage and validation gates.

## 1. Start the target

1. `pnpm build`, then start the production build on port 3100 without email: `PORT=3100 CONTACT_DELIVERY=drop node apps/web/scripts/serve-standalone.mjs` (PowerShell: set `$env:PORT` and `$env:CONTACT_DELIVERY` first). Run it in the background and stop it when done.
2. The only in-scope target is `http://localhost:3100`, listed in `.claude/bughunter/scope.md`. Check every host with the plugin's `/claude-bughunter:scope` (or `python3 <plugin>/engine/scope.py <host> --md .claude/bughunter/scope.md`) before any request. Out of scope is a hard stop.
3. The live site, `rcalvert.dev`, is out of scope unless the owner asks for a live run in this conversation. Even then only from the owner's laptop (cloud sessions can't reach it), black box, at a gentle rate, and never against Cloudflare, AWS or GitHub themselves. For that run, move `rcalvert.dev` to "In scope" in your working copy only and put it back afterward; never commit that change.

## 2. Hunt

1. Run `/claude-bughunter:hunt http://localhost:3100 --source-code .`. When it asks, pick **WAPT / BugHunting**, then **Black Box** (the site has no logins). Don't ask for or accept a SOW; the owner owns this project.
2. Put the plugin's working files (`targets/`, `recon/`, `findings/`) only in the git-ignored folders of the same names. Don't turn on its `--use-memory` ledger.
3. Skip anything the existing suites already prove (see `tests/security/README.md`), unless a test there looks wrong.
4. Run each candidate through `/claude-bughunter:triage` and drop the ones that fail. Keep the rest, even low severity: the owner decides.
5. Stop the server.

## 3. Report to the owner

Never put findings in a commit, PR, issue, comment or any file git tracks: the repo is public and the site is live. Write the report to `findings/bughunter-<yyyy-mm-dd>.md` (git-ignored) and give it to the owner in the reply. One row per finding, sorted by severity:

| ID             | Severity                      | Where              | What happens               | Suggested fix | Regression test               |
| -------------- | ----------------------------- | ------------------ | -------------------------- | ------------- | ----------------------------- |
| BH-YYYYMMDD-NN | Critical/High/Medium/Low/Info | route or file:line | one sentence, with a repro | one sentence  | suite and spec it would go in |

Below the table, add the exact request or steps to reproduce each one. Then ask the owner which IDs to fix, and stop. Don't fix anything they haven't picked.

## 4. Fix the picked findings

For each picked ID, on its own `bugfix/<short-name>` branch off `develop`, with its own PR:

1. Write the regression test first and see it fail against the current code. Put it where the bug lives: `tests/security/` for anything a request can reach, `tests/e2e/` for browser behavior, or a Vitest test beside the code in `apps/web/`. Start its title with the area, not the tool, and add a comment `// Regression: BugHunter <ID>`.
2. Fix the code; the test passes. Run `pnpm check` and the suite you changed.
3. The PR describes the bug plainly enough to review. For a Critical or High finding, ask the owner first whether to open it as a GitHub security advisory instead, so the details stay private until the fix is live.
4. Record each fixed finding in `tests/security/README.md` under "What the tests found" (or the matching suite's README) once its PR is open.

Findings the owner leaves unfixed stay only in the git-ignored report.
