# Testing and CI

## 0007 Playwright runs in its Linux image

Screenshots depend on the system, fonts and browser build, so CI and `pnpm e2e:docker` run the suite in Playwright's own image. That is the only way to refresh baselines. Functional specs also run natively.

- Tests run against the production build, not the dev server. Retries are off, so flakiness shows.
- `@playwright/test` and the image tag must be updated together, in CI and in the Docker script, and then the baselines.
- Fonts are self-hosted, so builds and tests make no outside request.

## 0008 Every export has TSDoc

TypeDoc fails CI on an undocumented export or a broken link, so comments keep up with the code. TypeDoc must support a new TypeScript version before the repo can move to it. The HTML output isn't committed.

## 0016 One required check, unaffected jobs skipped

A first job lists the PR's changed files, and heavy jobs run only when files that affect them changed. Lint always runs. A final `CI passed` job needs all the others and is the only check the ruleset requires, since GitHub's own `paths-ignore` would leave required checks waiting forever.

- A new path that affects the build must be added to the filter, or PRs that touch only it skip the tests.
- Actions from outside GitHub are pinned by commit, with the version in a comment, since a tag can be moved. Dependabot updates both.
- A new job must be added to `CI passed`'s `needs`, or its failure won't block a merge.

## 0017 The full suite runs once per release

- **Quick tier**, for PRs into `develop`, hotfix PRs and pushes to `main`: lint, types, unit tests, builds, Python, `@smoke` on Chromium and the specs the PR changed.
- **Full tier**, for manual runs on any branch: every browser, visual and security tests, and the SIP tests marked `slow`, which wait minutes for a limit.
- **Lint only**, for release PRs.

`/release` runs the full tier on `develop`, cuts the release branch from that exact commit, and links the run in the release PR. A fix pushed to a release branch needs a new full run. A bug that only another browser or an unchanged spec would catch shows up at release time, a fair trade at this repo's pace.

## 0022 Visitors can start test runs

The `/tests` page lets visitors start real runs of the Playwright and telephony tests on GitHub Actions, in a workflow of their own that builds and tests a copy of `main`, never the live site. That workflow has no secrets and a read-only token.

- **No visitor text reaches GitHub.** The browser sends test ids and browser names, which the server looks up in the newest full run on `main`.
- **The server's token** is limited to this repo and "Actions: read and write", and is kept in Parameter Store. Without it, the page shows saved runs and starts none. Someone who stole it could start, cancel or delete runs, and start `deploy.yml` within the `production` environment's branch rule, but couldn't change code or read secrets. Revoking it stops that.
- **Limits:** one visitor run at a time, a minute's wait between runs, 20 per UTC day.
- **Results** come from a small artifact with only the fields the page shows, because the HTML report holds commit authors' email addresses. Artifacts from forks are ignored.
- **Telephony results** come from a pytest plugin (`telephony_harness/site_report.py`). Each test call's SIP and IVR log is public, so CI hides addresses, tokens and credentials with the browser phone's own scrubber and uploads only the cleaned file. A last job joins both kinds of results in one `test-results` artifact. Tests that wait minutes for a limit can't be picked.
- **The run history** lists every finished CI and visitor run on GitHub, also those with no test results. A Playwright test compares it with GitHub's own list, on the live site after each deploy.
- **Saved runs** in the repo cover older runs and GitHub outages. GitHub deletes artifacts after 90 days, so refresh them with `scripts/pull-test-runs.mjs` around each release.
- Test suites, and local servers without a token, replay a saved run and say so. Production never simulates.

## 0040 Tests live apart from the code

Every test and test helper is in `tests/`, none beside the code it covers. What ships then holds no test code, and there is one place to look.

- Unit tests of the site and of the telephony apps are two workspace packages with their own dependencies, so the apps' own packages list only what they ship.
- The site's tests mirror the site's folders. Telephony tests are grouped by topic (SIP, IVR, speech, bridge, tokens, relay, phone), Python and TypeScript side by side, since one topic often spans both.

## 0043 CodeQL scans pull requests

CodeQL runs from a workflow file on PRs and pushes to `develop` and `main`, and weekly. GitHub's default setup scanned only `main` here, so an alert would have shown up after the release that shipped it. The two can't run together: GitHub refuses the workflow's results while default setup is on.

Each alert is checked against the real code. A real one gets a `bugfix/*` PR. A false alarm is dismissed on GitHub with a written reason, once the owner agrees, never by leaving code out of the scan.

## 0047 Secrets stay out of commits and public logs

The repo, its CI logs and its artifacts are public.

- **Commits:** GitLeaks checks the staged files before each commit, and CI checks the branch's history for commits made without the hooks. Its version and checksums are pinned in `scripts/gitleaks.mjs`, because it has no official npm package and Dependabot can't update it there.
- **Fake secrets in tests** are put together when the test runs, so no scanner reports them. The older ones are listed in `.gitleaks.toml`.
- **Test results for the site** pass through the phone's scrubber, Playwright's errors included. A test runs the report scripts on made-up secrets and reads what they write.
- **Deploys:** GitHub hides the AWS account number and the instance's id. It can hide the deploy role's ARN only if that is stored as a secret.
- **Traces:** a test that sends a token calls `fetch`, not Playwright's `request`, whose trace would keep the token in an artifact.
- **On the host,** Caddy's log hides call tokens in addresses, and the site logs an error's name and message, never the whole error.
