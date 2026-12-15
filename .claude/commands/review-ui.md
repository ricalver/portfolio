---
description: Audit changed UI files against the web interface guidelines and AGENTS.md
argument-hint: '[path or git range, default: changes vs main]'
allowed-tools: Read, Grep, Glob, Bash(git diff*), Bash(git status*)
---

Review UI changes for compliance with this repo's UI rules.

1. Find the files to review. If `$ARGUMENTS` is a path, use it. Otherwise list changed `.tsx`, `.ts` and `.css` files under `apps/web/` with `git diff --name-only main...HEAD` plus uncommitted changes.
2. Read the rules:
   - `docs/vendor/web-interface-guidelines.md` if it exists, otherwise the web-design-guidelines skill if installed.
   - The "Repo-specific rules" section of `AGENTS.md`.
3. Read each file and check it against every rule that applies (forms, focus, keyboard, labels, aria-live, motion, colour, contact-detail privacy, repo links).
4. Report violations only, grouped by file, one per line, as `path:line  rule  what to change`. End with a count. If there are none, say so in one line.

Do not edit files. Suggest fixes; the user decides.
