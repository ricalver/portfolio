---
description: Run the full test suite and a BugHunter pass on develop, then cut release/x.y.z and open the release PR
argument-hint: '[version, such as 1.2.0; default: the next version from the commits]'
allowed-tools: Bash(git fetch*), Bash(git status*), Bash(git log*), Bash(git tag*), Bash(git describe*), Bash(git ls-remote*), Bash(git merge-base*), Bash(git switch -c release/*), Bash(git merge*), Bash(git diff*), Bash(git add*), Bash(git commit*), Bash(git push -u origin release/*), Bash(git remote get-url*), Bash(pnpm ci:full*), Bash(pnpm install*), Bash(pnpm lint*), Bash(pnpm exec prettier*), Bash(gh api*), Bash(git switch --detach*), Bash(pnpm build), Bash(node apps/web/scripts/serve-standalone.mjs*), Bash(python3 *scope.py*), Read, Edit, Write, Grep, Skill
---

Cut release `$ARGUMENTS` (or the next version, if empty). The full test suite runs once here, on the `develop` commit the release is cut from, and release PRs run lint only (ADR 0017). So never open a release PR without a passing full run for the commit it starts from.

This works from a laptop and from a Claude Code cloud session: both start and watch the run through `gh api`, which `pnpm ci:full` calls. Read the git-branching skill first: never push to `main` or `develop`, never merge a PR.

## 1. Check the starting point

1. `git status` must be clean. Then `git fetch origin develop main --tags`.
2. Pick the version. With no argument, read `git log --first-parent --pretty='%s' <latest tag>..origin/develop`: any breaking change means a major bump, any `feat` a minor bump, otherwise a patch. Say which version you picked and why in one line.
3. Stop and say why if `release/<version>` exists on origin (`git ls-remote origin 'refs/heads/release/*'`), the tag `v<version>` exists, or a release PR into `main` is already open (`gh api 'repos/{owner}/{repo}/pulls?base=main&state=open'`).
4. Stop if `origin/develop` has no commits since the latest tag: there is nothing to release.
5. Check for open code scanning alerts:
   - The latest CodeQL run on `develop` (`gh api 'repos/{owner}/{repo}/actions/workflows/codeql.yml/runs?branch=develop&event=push&per_page=1'`) must have passed for the `origin/develop` commit. If it is still running, wait for it.
   - List the high and critical alerts: `gh api 'repos/{owner}/{repo}/code-scanning/alerts?ref=refs/heads/develop&state=open&per_page=100' --jq '.[] | select(.rule.security_severity_level == "high" or .rule.security_severity_level == "critical") | [.number, .rule.id, .most_recent_instance.location.path, .most_recent_instance.location.start_line] | @tsv'`.
   - If there are any, stop. Check each against the code and tell the owner which are real and which are false alarms, with the reason. Real ones get a `bugfix/*` PR. Dismiss a false alarm only after the owner agrees.
   - Cloud sessions can't read alerts (403). There, run the same command with `gh` on the owner's laptop, or ask the owner to check the repo's Security tab. Never skip this check silently.

## 2. Run the full suite on develop

1. Start it: `pnpm ci:full --ref develop --no-wait`. The last line is JSON with the run's `id`, `url` and `headSha`.
2. Wait: `pnpm ci:full --run <id> --timeout 9`. Exit code 2 means it is still running, so run the same command again. It prints only status changes, so don't stream or fetch job logs while it runs. A full run takes about 10 to 20 minutes.
3. If it doesn't pass (exit 1), stop. Report the run URL and `failedJobs`, and don't cut the release. A fix goes through a normal `bugfix/*` PR into `develop`, then `/release` runs again.
4. Keep `headSha` and the run URL. The release starts from that exact commit, even if `develop` has moved on since.

## 3. Hunt for bugs

1. `git switch --detach <headSha>`, then run `/bug-hunt` on it (the whole site, not a focus). It hunts the local production build only.
2. If it finds nothing, say so in one line and go on to step 4.
3. If it finds anything, give the owner the report, ask which IDs to fix and whether to hold the release for them, and stop. Picked fixes go through `bugfix/*` PRs into `develop`, each with its regression test, then `/release` starts over. Cut the release now only if the owner says to release without them.
4. Keep only a count for the PR body, such as "BugHunter: 3 findings, none blocking (owner reviewed)". No details: the repo is public.

## 4. Cut the release branch

1. `git switch -c release/<version> <headSha>`.
2. If `origin/main` isn't an ancestor of it (`git merge-base --is-ancestor origin/main HEAD` fails), the last release wasn't merged back into `develop`. Run `git merge --no-ff origin/main`. If that brings in anything beyond version numbers and `CHANGELOG.md` (check with `git diff <headSha> HEAD --stat`), stop and ask: that code didn't run in the full suite.
3. Bump the version everywhere the previous one appears: `package.json`, `apps/web/package.json`, `tests/e2e/package.json`, `tests/security/package.json`, `tests/web/package.json`, `tests/telephony/package.json`, `tests/telephony/pyproject.toml`, `apps/ivr/pyproject.toml` and those two projects' own entries in the root `uv.lock`. Grep for the old version to find any new spots; don't touch dependency versions.
4. Add a `## [<version>] - <today>` section at the top of `CHANGELOG.md` in the Keep a Changelog style the file already uses: Added, Changed and Fixed, one bold lead-in and one plain sentence per item, written for someone visiting the site or reading the repo. Build it from the merged PRs since the last tag, like `/release-notes` does.
5. Check what the release PR's CI will check: `pnpm lint:format` and `pnpm lint:md`.
6. One commit, `chore(repo): release <version>`, then `git push -u origin release/<version>`.

## 5. Open the release PR

Create it with `gh api repos/{owner}/{repo}/pulls -X POST -f base=main -f head=release/<version> -f title='Release <version>' -F body=@<file>`. Read `{owner}/{repo}` from `git remote get-url origin`. The body has:

- One line: the full suite passed on `<headSha>` (linked to the commit), with the run URL.
- The BugHunter count line from step 3.
- The new `CHANGELOG.md` section.
- After merge: tag `v<version>` on the merge commit, and merge `release/<version>` back into `develop` through a PR. The deploy workflow starts on the merge to `main` and waits for approval in the `production` environment.
- A note that CI on this PR runs lint only, by design.

Leave out any "Requested by" line and any links to chats or agent sessions. Then assign the repo owner (`gh api repos/{owner}/{repo}/issues/<number>/assignees -X POST -f 'assignees[]=<owner>'`) and request their review (`gh api repos/{owner}/{repo}/pulls/<number>/requested_reviewers -X POST -f 'reviewers[]=<owner>'`), as two separate calls. Either may fail on your own PR; carry on.

## 6. Report

Reply in three lines or fewer: the version, the release PR link and the full-suite run link. Don't merge anything.

If a fix later lands on the release branch, run `pnpm ci:full --ref release/<version>` and add the new run's link to the PR before it merges.
