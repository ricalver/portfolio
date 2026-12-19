# 0018. Use Playwright CLI for agent page checks

- Status: accepted
- Date: 2026-12-19

## Context

Agents often need to look at a running page: checking a design change on localhost, confirming a fix, or debugging the live site. Without a browser tool they read source or ask for screenshots. Browser tools that return the whole accessibility tree after every step (such as Playwright MCP) fill the context quickly.

## Decision

Agents use [Playwright CLI](https://github.com/microsoft/playwright-cli) (`@playwright/cli`, Apache-2.0, pinned to 0.1.27 and run through `npx`), described by the short `playwright-cli` skill in `.claude/skills/`. The CLI saves each snapshot to `.playwright-cli/` and replies with a link, so agents search it with `find` and read only what they need. It is not a project dependency and doesn't replace the test suites in `tests/`.

## Consequences

- Agents can check pages in cloud sessions and on the owner's laptop without screenshots, at a small token cost.
- The pinned version needs an occasional manual bump. The CLI bundles its own Playwright, separate from the version the tests pin.
- `.playwright-cli/` is ignored by git.

## Alternatives considered

- Playwright MCP: same browser engine, but its tool schemas and full snapshots cost far more tokens per step.
- The upstream skill from `playwright-cli install --skills`: about 18 KB and also aimed at writing tests, which overlaps the `playwright-tests` skill. A short repo skill follows the `ui-essentials` approach.
- ego-lite: a desktop browser for macOS and Windows only, so it can't run in cloud sessions.
- context-mode: keeps large tool output out of the context, but reroutes every tool call through hooks, uses a source-available license (ELv2) and overlaps the CLAUDE.md "Save tokens" rules. Not adopted for now.
