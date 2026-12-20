# 0020. Run claude-bughunter only on release or request

- Status: proposed
- Date: 2026-12-20

## Context

The owner wants an AI-driven bug hunt of the site before each release, on top of the fixed suites in `tests/security/`. [claude-bughunter](https://github.com/elementalsouls/Claude-BugHunter) (MIT) is a Claude Code plugin with web app `hunt-*` skills, a deterministic scope checker and triage gates. It is built for bug bounty and red-team work, its skills load by topic, and its reports are meant for publishing, so used freely it would spend tokens on every security-flavored task, could probe hosts that aren't ours, and could leak open findings into a public repo.

## Decision

- The plugin is enabled in `.claude/settings.json`, but agents use it only through `/bug-hunt`, which runs only when the owner asks or from step 3 of `/release`. `CLAUDE.md` states this rule.
- The only target is the local production build. `.claude/bughunter/scope.md` lists it, and the plugin's `scope.py` checks every host against it (deny wins, default deny). The live site needs the owner's ask and runs from the owner's laptop.
- Findings are reported to the owner in a git-ignored `findings/` file and the chat, never in commits, PRs or issues. The owner picks which to fix. Each fix is its own `bugfix/*` PR with a regression test that fails first, in the suite where the bug lives.
- Recon, OSINT, HackerOne, Burp, red-team chains and the plugin's cross-engagement memory are not used.

## Consequences

- Each release gets one exploratory security pass, and every fixed finding becomes a permanent test in the normal suites, so CI keeps it fixed without the plugin.
- A release can wait on the owner's picks. The owner can choose to release without unpicked fixes.
- The plugin's skill list loads into every session's context, a small token cost. Updating the plugin is a manual `/plugin update`.

## Alternatives considered

- Running it in CI on every PR: costly, noisy, and its reports would land in public logs.
- Not enabling it in project settings: cloud sessions running `/release` wouldn't have it.
- OWASP ZAP alone: planned for M3 and still useful as a fixed scan, but it doesn't read the source or reason about this app's routes.
