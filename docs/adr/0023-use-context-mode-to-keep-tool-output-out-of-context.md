# 0023. Use context-mode to keep tool output out of context

- Status: proposed
- Date: 2026-12-20

## Context

Agents working on this repo spend most of their context on tool output: test runs, CI logs, `gh api` JSON, lockfiles and long docs. `CLAUDE.md` already has "Save tokens" rules (skip large files, quiet reporters), but they rely on each agent remembering them. The owner installed [context-mode](https://github.com/mksglu/context-mode), a Claude Code plugin that runs commands in a local sandbox, keeps full output in a per-project SQLite index under `~/.context-mode`, and returns only what the agent asks for. Its `PreToolUse` hook stops large `Read`, `WebFetch` and curl calls and names the `ctx_*` call to use instead.

The plugin is source-available under the Elastic License 2.0 (ELv2). That allows using it for this project; it only forbids offering it as a hosted service or removing its license checks. Nothing from it is vendored into this MIT repo.

## Decision

- Enable the plugin for the project in `.claude/settings.json` (`extraKnownMarketplaces` plus `enabledPlugins`), so every Claude Code session in the repo gets it, the same way as `claude-bughunter` (ADR 0020).
- Give the `qa-reviewer` and `security-reviewer` subagents the `ctx_*` tools, since the hook redirects their big Reads too and they already have Bash.
- Auto-allow only its read-only tools: `ctx_search`, `ctx_index`, `ctx_resume`, `ctx_stats` and `ctx_doctor`. `ctx_execute` and `ctx_batch` run arbitrary code, so they keep asking for permission. The plugin's hook applies the project's Bash deny rules to code sent to `ctx_execute`, but a hook error fails open, so the prompt stays as the second guard.
- `CLAUDE.md` tells agents when to use it (long command output, docs, resume after compaction) and keeps the existing "Save tokens" rules as the fallback when the plugin isn't loaded.
- The Gateway (a separate hosted service) is not used. All data stays on the machine running the agent.

## Consequences

- Long test and CI output no longer lands in the context window, so sessions last longer before compaction.
- A session's tool output is stored in `~/.context-mode` on that machine. `ctx_purge` deletes it; it never leaves the machine.
- Agents on machines without Node 24.15+ or without the plugin fall back to the plain rules. Updating the plugin is a manual `claude plugin update context-mode@context-mode`.
- Its skill list and hook replies add a small fixed cost to each session.

## Alternatives considered

- Keep only the written "Save tokens" rules: no install, but nothing enforces them.
- Install it per user only (no project settings): cloud sessions and other contributors wouldn't get it.
- Auto-allow `ctx_execute`: fewer prompts, but it would let any command run unprompted whenever the hook fails open.
