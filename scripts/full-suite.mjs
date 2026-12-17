// Runs the full CI suite (every browser and device, visual and security tests) on a branch
// through the GitHub API, and waits for the result. Needs the GitHub CLI (`gh`), signed in.
//   pnpm ci:full                     full suite on develop, wait for the result
//   pnpm ci:full --ref feature/x     on another branch
//   pnpm ci:full --no-wait           start it, print the run's URL and exit
//   pnpm ci:full --run 123456789     don't start one: wait for an existing run
//   pnpm ci:full --timeout 9         stop waiting after 9 minutes (default 45)
// It prints a line only when the run's status changes, then a JSON summary on the last line
// ({ id, url, ref, headSha, conclusion, failedJobs }) that the /release command reads.
// Exit code: 0 passed, 1 failed or cancelled, 2 still running at the timeout (wait again with
// --run). An agent whose shell commands time out at 10 minutes should pass --timeout 9.
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const ref = option('--ref') ?? 'develop';
const wait = !args.includes('--no-wait');
const timeoutMinutes = Number(option('--timeout') ?? 45);
const workflow = 'ci.yml';

/** Calls `gh api` and returns the parsed JSON body (an empty object for 204 responses). */
function gh(apiArgs) {
  const result = spawnSync('gh', ['api', ...apiArgs], { encoding: 'utf8' });
  if (result.error) {
    throw new Error(
      `Could not run gh (${result.error.message}). Install it and run gh auth login.`,
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `gh api ${apiArgs.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`,
    );
  }
  return result.stdout.trim() ? JSON.parse(result.stdout) : {};
}

/** owner/name of the repo, from GITHUB_REPOSITORY or the origin remote. */
function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const url = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).stdout.trim();
  const match = url.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\/?$/);
  if (!match)
    throw new Error(`Can't read the GitHub repo from origin (${url}). Set GITHUB_REPOSITORY.`);
  return match[1];
}

const repo = repoSlug();
let id = option('--run');

if (!id) {
  const dispatchedAt = new Date(Date.now() - 10_000).toISOString();
  const dispatch = gh([
    '-X',
    'POST',
    `repos/${repo}/actions/workflows/${workflow}/dispatches`,
    '-f',
    `ref=${ref}`,
    '-F',
    'return_run_details=true',
  ]);
  // The API returns the new run's id. Where it doesn't, find the newest manual run on the ref.
  id = dispatch.workflow_run_id;
  for (let attempt = 0; !id && attempt < 10; attempt += 1) {
    await sleep(3_000);
    const query = `event=workflow_dispatch&branch=${encodeURIComponent(ref)}&created=%3E%3D${dispatchedAt}&per_page=1`;
    id = gh([`repos/${repo}/actions/workflows/${workflow}/runs?${query}`]).workflow_runs?.[0]?.id;
  }
}
if (!id) throw new Error(`Started the full suite on ${ref}, but couldn't find its run.`);

let run = gh([`repos/${repo}/actions/runs/${id}`]);
console.log(`Full suite on ${run.head_branch} (${run.head_sha.slice(0, 7)}): ${run.html_url}`);

const summary = (failedJobs = []) =>
  JSON.stringify({
    id,
    url: run.html_url,
    ref: run.head_branch,
    headSha: run.head_sha,
    conclusion: run.conclusion ?? run.status,
    failedJobs,
  });

if (!wait) {
  console.log(summary());
  process.exit(0);
}

const deadline = Date.now() + timeoutMinutes * 60_000;
let lastStatus = '';
while (run.status !== 'completed') {
  if (run.status !== lastStatus) {
    console.log(`${new Date().toISOString().slice(11, 16)} UTC  ${run.status}`);
    lastStatus = run.status;
  }
  if (Date.now() > deadline) {
    console.error(`Still ${run.status} after ${timeoutMinutes} minutes. Check ${run.html_url}`);
    console.log(summary());
    process.exit(2);
  }
  await sleep(30_000);
  run = gh([`repos/${repo}/actions/runs/${id}`]);
}

const failedJobs =
  run.conclusion === 'success'
    ? []
    : gh([`repos/${repo}/actions/runs/${id}/jobs?per_page=100`])
        .jobs.filter((job) => !['success', 'skipped'].includes(job.conclusion))
        .map((job) => job.name);
console.log(`${new Date().toISOString().slice(11, 16)} UTC  ${run.conclusion}`);
console.log(summary(failedJobs));
process.exit(run.conclusion === 'success' ? 0 : 1);
