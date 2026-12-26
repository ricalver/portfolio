---
name: playwright-cli
description: Look at a running page (localhost or rcalvert.dev) from the agent with the Playwright CLI, for design checks, debugging and checking a fix. Not for writing or running the test suites; use the playwright-tests skill and pnpm e2e for those.
allowed-tools: Bash(npx -y @playwright/cli@0.1.27:*)
---

# Playwright CLI

[Playwright CLI](https://github.com/microsoft/playwright-cli) (Apache-2.0) drives a headless browser from the shell. Each command saves the page snapshot to a file under `.playwright-cli/` and replies with a link to it, so the page never lands in the context unless you read it. See [ADR 0038](../../../docs/adr/agent-tooling.md#0038-playwright-cli-for-looking-at-pages).

Use it to see a page while working. Tests still go in `tests/e2e/` and run with `pnpm e2e`.

## Run it

The version is pinned. Write the full command each time, since shell aliases don't carry between agent commands:

```bash
npx -y @playwright/cli@0.1.27 open http://localhost:3000/      # start the browser and load a page
npx -y @playwright/cli@0.1.27 goto http://localhost:3000/contact
npx -y @playwright/cli@0.1.27 find "Send message"              # search the snapshot, returns refs like e15
npx -y @playwright/cli@0.1.27 click e15
npx -y @playwright/cli@0.1.27 fill e21 "hello"
npx -y @playwright/cli@0.1.27 press Enter
npx -y @playwright/cli@0.1.27 resize 390 844                   # phone width
npx -y @playwright/cli@0.1.27 set-color-scheme dark
npx -y @playwright/cli@0.1.27 console                          # console messages
npx -y @playwright/cli@0.1.27 requests                         # network requests
npx -y @playwright/cli@0.1.27 close
```

`npx -y @playwright/cli@0.1.27 --help` lists everything else (tabs, storage, routes, tracing, video).

## Save tokens

- Prefer `find` over reading a whole snapshot file. If you need the file, read only the part you need.
- Use `screenshot` only when the owner asks for one; the snapshot covers most checks.
- Never commit `.playwright-cli/` (it is in `.gitignore`).
- Close the browser when done. Headless sessions also shut down after an hour idle.

## Cloud sessions

The proxy allows only some hosts, so use localhost or rcalvert.dev. Start the site the way `docs/local-testing.md` describes, then point the CLI at it.
