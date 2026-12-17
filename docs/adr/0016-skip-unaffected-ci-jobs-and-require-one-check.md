# 0016. Skip unaffected CI jobs and require one summary check

- Status: accepted, amended by [0017](0017-run-the-full-suite-once-per-release.md) (which tiers run where)
- Date: 2026-12-17

## Context

Every PR ran the full CI suite: typecheck, unit tests, build, Playwright on five browsers and devices, Python SIP tests and a Docker image build. A PR that only changes docs, `.claude/` or `CLAUDE.md` gains nothing from those jobs and waits several minutes for them.

GitHub's `paths-ignore` would skip the whole workflow, but then its required status checks never report and the PR can't merge. The branch ruleset also listed five job names, so renaming or adding a job meant editing the ruleset.

## Decision

`ci.yml` starts with a `changes` job that uses `dorny/paths-filter`, pinned to a commit, to list the PR's changed files. The heavy jobs run only when files that affect them changed: the web app, the SIP bridge, tests, Docker and deploy files, package and lock files, TypeDoc config and the workflow itself. Lint (ESLint, Prettier, Markdownlint) and repo lint (actionlint, hadolint, shellcheck, cfn-lint, line endings) run on every change because they are quick and cover every kind of file.

Pushes to `main` and `develop`, manual runs and PRs into `main` (release and hotfix PRs) always run everything, so what ships is always fully tested.

A final `CI passed` job needs every other job. It fails if any of them failed or was cancelled and passes if they passed or were skipped. It is the only check the ruleset requires.

## Consequences

- Docs and agent-config PRs run only the quick lint jobs.
- The filter is by changed files, not branch name, so a `doc/*` or `claude/*` branch that touches app code still gets the full suite.
- A new path that affects the build must be added to the filter, or PRs that only touch it skip the tests. The push to `develop` after merge still runs everything, so a gap shows up there.
- A new job must be added to `CI passed`'s `needs`, or its failure won't block merges.

## Alternatives considered

- Filter by branch name (`doc/*`, `claude/*`): a branch name says nothing about what changed.
- `paths-ignore` on the workflow: required checks never report and PRs wait forever.
- A second, no-op workflow with the same job names for ignored paths: two files to keep in sync, and it still breaks when job names change.
