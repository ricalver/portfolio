# Agent tooling

## 0020 BugHunter only on release or request

The [claude-bughunter](https://github.com/elementalsouls/Claude-BugHunter) plugin gives each release one exploratory security pass. It is built for bug bounties, so used freely it would spend tokens, probe hosts that aren't ours and leak findings into a public repo.

- It runs only through `/bug-hunt`, when the owner asks or from `/release`.
- Its only target is the local production build, enforced by a scope file. The live site needs the owner's ask.
- Findings stay private, in a git-ignored folder. The owner picks which to fix, and each fix is its own PR with a regression test that fails first.

## 0023 context-mode keeps tool output out of context

The [context-mode](https://github.com/mksglu/context-mode) plugin is enabled for the project. It stores long command output in a local index and returns only what the agent asks for. Nothing leaves the machine.

- Only its read-only tools are allowed without asking. `ctx_execute` and `ctx_batch` run code, and the hook that applies the Bash deny rules to them fails open, so they keep prompting.
- It needs Node 24.15 or later. Without it, agents follow the "Save tokens" rules in `CLAUDE.md`.
- Its license (Elastic 2.0) allows this use, and nothing from it is copied into this MIT repo.

## 0038 Playwright CLI for looking at pages

Agents look at a running page with [Playwright CLI](https://github.com/microsoft/playwright-cli), described by a short skill, instead of asking for screenshots. It saves each snapshot to a file and returns a link, which costs far fewer tokens than Playwright MCP's full snapshots. It runs through `npx` at a pinned version that is bumped by hand, and it doesn't replace the test suites.
