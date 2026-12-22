---
description: Full design review of the site against the complete web interface guidelines (occasional, costly)
argument-hint: '[path or pattern, default: apps/web/]'
allowed-tools: Read, Grep, Glob, Skill, Bash(npx -y @playwright/cli@0.1.27 *)
---

Run a full design review. This reads the complete guidelines, so use it sparingly: before a release or when the owner asks. For everyday changes use `/review-ui`.

1. Files: `$ARGUMENTS` if given, otherwise the `.tsx`, `.ts` and `.css` files under `apps/web/app/` and `apps/web/components/` (skip tests, generated files and `public/`).
2. Rules: the full `docs/vendor/web-interface-guidelines.md`, `references/craft-review.md` in the `web-design-guidelines` skill, then the "Repo-specific rules" section of `AGENTS.md`, which wins where they differ.
3. Check each file against every rule that applies.
4. Report violations only, grouped by file, one per line, as `path:line  rule  what to change`. Then list up to five rules from the full guidelines that `ui-essentials` misses and this site needs, so the short skill can be updated. End with a count.

Do not edit files. Suggest fixes; the owner decides.
