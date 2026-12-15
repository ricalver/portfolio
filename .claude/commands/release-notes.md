---
description: Draft release notes from PRs merged since the last tag
argument-hint: '[since tag, default: latest tag]'
allowed-tools: Bash(git log*), Bash(git tag*), Bash(git describe*), Read
---

Draft release notes for changes since `$ARGUMENTS` (or the latest tag if empty).

1. List merged commits with `git log --first-parent --pretty='%s' <since>..HEAD`.
2. Group by Conventional Commit type: Features, Fixes, Tests, CI/CD, Docs, Chores. Drop `chore(deps)` unless it fixes a security issue.
3. Rewrite each line as one plain sentence a hiring manager would understand. Keep PR numbers.
4. Open with a two-sentence summary of what changed for a visitor to the site.

Output Markdown only. Do not create tags or releases.
