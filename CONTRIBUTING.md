# Contributing

This is a personal portfolio, but it is run like a team repo so the process is visible.

## Setup

1. Install Node.js 24+, pnpm 12 and [uv](https://docs.astral.sh/uv/). On Windows, install Docker Desktop with the WSL 2 backend.
2. `pnpm install` (this also installs the lefthook git hooks).
3. `pnpm check` should pass before you change anything.

## Workflow

The repo uses git-flow. The branch types and rules are in [the git-branching skill](.claude/skills/git-branching/SKILL.md).

1. Branch from `develop`: `feature/<topic>`, `bugfix/<topic>`, `update/<topic>`, `test/<topic>` or `doc/<topic>`.
2. Keep one topic per commit, in [Conventional Commits](https://www.conventionalcommits.org/) form, for example `feat(web): add contact form`. The `commit-msg` hook checks this.
3. Open a pull request into `develop` using the template. The `CI passed` check must be green and CODEOWNERS must approve. PRs that change only docs or agent config skip the heavy CI jobs; see [ADR 0016](docs/adr/testing-and-ci.md#0016-one-required-check-unaffected-jobs-skipped).
4. Releases go from `develop` to `main` through a `release/*` branch, after the full suite passes ([ADR 0017](docs/adr/testing-and-ci.md#0017-the-full-suite-runs-once-per-release)). Each merge into `main` deploys.

## Tests

- Add or update tests with every behavior change; a bug fix needs a test that failed before the fix.
- Never skip or weaken a failing test to get a green build.
- See [docs/testing-strategy.md](docs/testing-strategy.md) for which layer a test belongs in.

## Decisions

Changes to architecture, hosting, deploy, security boundaries or core tooling update the decision records in [docs/adr/](docs/adr/). Its README says how to add or change one.

## Line endings

The repo enforces LF. If you see CRLF warnings on Windows, run `git add --renormalize .`.
