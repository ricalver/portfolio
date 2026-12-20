---
name: git-branching
description: Git branching strategy and flow-aware automation for this repo. Auto-invokes when git-related topics, branch creation, branch naming, merging workflows, release branches, hotfixes, environment branches, or worktrees are mentioned. Integrates with existing commit, issue, and PR workflows.
---

# Git branching (git-flow)

## 1. Branch Model

```text
          v0.1                v0.2                           v1.0
main      --o------------------o------------------------------o------->
            |\                /                               ^
hotfix/*    | `-----o--------'                                |
            |        \                                         |
release/*   |         \                          ,--o-----o----'
            |          \                        /           \
develop     `--o---o----`----o-----------o----'-------------`--o----->
               |    \                     ^
feature/*      |     `---o---o-----------'      (merged when approved)
feature/*      `---o---o---o---o                (still in progress)
```

Reading it: `develop` starts from `main` at v0.1. A hotfix starts from `main`, merges into `main` (tagged v0.2) and into `develop`. Features start from `develop` and merge back into it. A release branch starts from `develop`, merges into `main` (tagged v1.0) and back into `develop`.

## 2. Branch Naming Conventions

| Branch               | Starts from                       | Merges into                | Holds                                                                                  |
| -------------------- | --------------------------------- | -------------------------- | -------------------------------------------------------------------------------------- |
| `main`               | (none)                            | (none)                     | Production-ready code, tagged releases                                                 |
| `develop`            | `main`                            | (none)                     | Integration branch for features                                                        |
| `feature/*`          | `develop`                         | `develop`                  | One new feature                                                                        |
| `feature/m2-ivr-dev` | `develop`                         | `develop` (at the M2 gate) | M2 integration branch: M2 phase branches start from it and PR back into it             |
| `release/*`          | `develop`                         | `main` and `develop`       | Release prep: version bump, notes, fixes                                               |
| `hotfix/*`           | `main`                            | `main` and `develop`       | Emergency production fixes                                                             |
| `bugfix/*`           | `develop`                         | `develop`                  | Bugs in features that are already merged                                               |
| `update/*`           | `develop`                         | `develop`                  | Changes to features that are already merged (not bugs), such as reworking test logging |
| `test/*`             | a `feature/*` branch or `develop` | the branch it came from    | Test-only changes                                                                      |
| `doc/*`              | a `feature/*` branch or `develop` | the branch it came from    | Documentation-only changes                                                             |
| `claude/*`           | `develop`                         | `develop`                  | Agent controls: `.claude/`, `CLAUDE.md`, `AGENTS.md`                                   |

## 3. Rules for Agents

- **The owner approves every merge into `develop` or `main`.** Agents may create branches, commit, push them and open PRs. Agents never merge, push or commit on `develop` or `main`, and never force-push.
- **Merging to fix conflicts is fine without approval.** An agent may merge `develop` into a working branch, or one working branch into another, to resolve or repair conflicts.
- **One topic per commit, on a branch for that topic.** Four fixes mean four commits. Before committing, check that the current branch matches the change; if not, switch to or create the right branch. Conventional Commits with the scopes in `CLAUDE.md`.
- **One feature per branch.** Use the prefixes in the table with a short kebab-case name, such as `feature/contact-form` or `bugfix/footer-link`. Never `feat/`.
- **Agents do not delete branches.** Remote branch deletes are refused in Claude Code cloud sessions: the git proxy drops `git push --delete` and the GitHub API returns 403. The owner removes merged branches, with **Delete branch** on the PR or the **Automatically delete head branches** setting.
- **Push often** so work is never only on one machine.

## 4. Pull Requests and Review

- Open a **draft PR** into `develop` once a feature takes shape, and mark it ready for review when you think it is done.
- Code review happens **on the PR**, so the reasoning stays public. Watch the PR, answer each review comment in its thread, push fixes as new single-topic commits and resolve the threads you addressed.
- Design work is reviewed on the local dev server, not in PR comments. When it settles, add a PR comment that sums up what changed and why.

## 5. Common Operations

Merges into `develop` and `main` are the owner's to do, normally by merging a PR. The merge commands below show what that does; run them only when the owner tells you to. Merging `develop` into your own branch to fix conflicts needs no approval.

Start a feature:

```sh
git fetch origin
git switch -c feature/contact-form origin/develop
git push -u origin feature/contact-form
```

Keep a feature current with `develop` (merge, no rebase of pushed work):

```sh
git fetch origin
git merge origin/develop
git push
```

Merge a feature into `develop`, **only after the owner approves** (usually through a PR the owner merges):

```sh
git switch develop && git pull
git merge --no-ff feature/contact-form
git push origin develop
```

Cut a release with the `/release` command: it runs the full test suite on `develop` first and cuts the branch only from a commit that passed. By hand, the steps are below; merge into `main` and back into `develop` only once approved:

```sh
git switch -c release/1.0 origin/develop     # bump version, release notes, fixes only
git push -u origin release/1.0
# after approval:
git switch main && git pull && git merge --no-ff release/1.0
git tag -a v1.0 -m "v1.0" && git push origin main --tags
git switch develop && git pull && git merge --no-ff release/1.0 && git push
```

Hotfix production:

```sh
git switch -c hotfix/1.0.1 origin/main
git push -u origin hotfix/1.0.1
# after approval: merge into main, tag v1.0.1, then merge into develop (same steps as a release)
```

## 6. Current State

- `develop` was created on 2026-12-17 from `feat/m1a-site-design`. New work branches off `develop` as `feature/*`.
- `feat/m1a-site-design` and the other `feat/*` branches are kept. Do not delete or rename them.
- PR 8 (`feat/m1a-site-design` into `main`) is closed. M1 goes live through a `release/*` PR from `develop` into `main`.
- **M2 integration branch** `feature/m2-ivr-dev` (created 2026-12-20 from `develop`). M2 (browser phone and Asterisk IVR) phase branches, such as `feature/m2-asterisk-ivr`, start from it and PR back into it. Work not tied to M2 still branches off `develop`. Merge `develop` into `feature/m2-ivr-dev` after each merge into `develop`, which needs no approval. When the M2 gate passes, it gets one PR into `develop`, with the phone hidden in production until M3. After that, voice work branches off `develop` like any other feature.
- CI runs a quick tier on every PR and on pushes to `main`, and lint only on release PRs. The full suite runs on manual runs (`pnpm ci:full`), which `/release` starts on `develop` before cutting a release (ADR 0017). Deploys run only from `main` or a `v*` tag, behind the `production` environment.
