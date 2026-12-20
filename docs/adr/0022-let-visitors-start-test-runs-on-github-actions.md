# 0022. Let visitors start test runs on GitHub Actions

- Status: proposed
- Date: 2026-12-20
- Builds on: [0017](0017-run-the-full-suite-once-per-release.md)

## Context

The `/tests` page shows this site's Playwright runs. The owner wants visitors to start real runs from it, in this repository, with the site's server starting them. That puts a credential on a public server and lets strangers use the account's CI runners.

## Decision

- **A workflow of its own**, `visitor-tests.yml`, started by `workflow_dispatch`. It builds `main`, the version visitors are looking at, on the runner and tests that copy, never the live site. It has no secrets, a read-only token, and a 15 minute limit. Contact mail is dropped and test runs inside the run are simulated, as in every suite.
- **The server starts it**, through `POST /api/test-runs`. The browser sends test ids and browser names; the server looks them up in the newest full CI run of a commit on `main` and builds the job's input from that, so no visitor text reaches GitHub. The same request checks apply as on the contact endpoint. API tests always run in the API project, without a browser to pick.
- **No way to deploy.** `deploy.yml` runs on a push to `main` or by hand. A visitor run does neither, and its own token cannot write anything. The server only ever starts `visitor-tests.yml`. Unit tests check the workflow files for this.
- **A fine-grained token**, limited to this repository and "Actions: read and write", created by the owner and kept in Parameter Store as `test-runs-token`. Without it the page still shows saved runs and starts none.
- **Limits:** one visitor run at a time, a minute's wait for each visitor after their own run ends, 20 per UTC day. The first and last are checked against GitHub's own list, so a restart does not reset them.
- **Results come back as data.** Every CI run and visitor run uploads a small `test-results` artifact with only the fields the page shows. The HTML report is not used directly because it holds commit authors' email addresses. The server reads the artifact and caches it. Artifacts from forks are ignored. The page lists every run on every branch and every visitor run, and fetches a run's results when it is picked.
- **Saved runs in the repo** (`saved-runs.json`) cover runs from before this and any time GitHub does not answer. GitHub is asked for the newest 100 runs of each workflow since the last saved one, and deletes artifacts after 90 days, so `scripts/pull-test-runs.mjs` should be run and committed now and then, such as with each release. Pull request runs from before this kept only their totals.
- **Simulated elsewhere.** The Playwright suites, and local servers without a token, replay a saved run and say so on the page. Production never simulates. A local server with `TEST_RUNS_TOKEN` starts real runs, with the workflow from the branch in `TEST_RUNS_REF` if set.
- Libraries: `react-intersection-observer` (loading tests while scrolling), `@octokit/rest` (GitHub's client), `swr` (polling), `fflate` (unzipping), `lru-cache` (keeping recent reports, and each visitor's last run, in memory).

## Consequences

- GitHub only starts a workflow that exists on the default branch, so visitor runs begin working with the release that brings `visitor-tests.yml` to `main`.
- "Actions: write" also allows canceling, rerunning and deleting runs, deleting artifacts and caches, and starting any other workflow with a manual trigger, including `deploy.yml` (the `production` environment's branch rule limits what that can deploy). Someone who took over the web container could do those, but could not change code, read secrets or approve anything. Revoking the token stops it.
- Runs are free in a public repository but share the account's job limit, so a visitor's run can delay CI by one job.
- The page, a few times a minute at most, depends on GitHub's API and shows what it has when that fails.

## Alternatives considered

- Only the owner starts runs, visitors browse: no token and nothing to abuse, but less to try.
- A separate repository for visitor runs: would keep the token away from this one. The owner chose this repository.
- A GitHub App: short-lived tokens, but a private key to guard instead and more to set up. Worth it if the token becomes a concern.
- Testing the live site: real traffic against a small host, and tests that change state.
