// Runs the Playwright suite inside the official Playwright Linux image, the same environment CI
// uses. Visual baselines must come from here so pixels match CI.
//   pnpm e2e:docker                        whole suite
//   pnpm e2e:docker --update-snapshots     refresh visual baselines
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const image = 'mcr.microsoft.com/playwright:v1.66.1-noble';
const repo = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv
  .slice(2)
  .map((arg) => `'${arg.replaceAll("'", "'\\''")}'`)
  .join(' ');

// Linux node_modules and build output live in named volumes so they never clash with the host's.
const volumes = [
  'node_modules',
  'apps/web/node_modules',
  'apps/web/.next',
  'tests/e2e/node_modules',
  'tests/telephony/node_modules',
  'tests/web/node_modules',
].flatMap((path) => ['-v', `portfolio-e2e-${path.replaceAll(/[/.]/g, '-')}:/work/${path}`]);

const script = [
  'npm install -g pnpm@12.29.0 >/dev/null',
  'pnpm install --frozen-lockfile --ignore-scripts',
  'pnpm --filter @portfolio/web build',
  `pnpm --filter @portfolio/e2e exec playwright test ${args}`,
].join(' && ');

const result = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '--ipc=host',
    '-e',
    'CI=1',
    '-v',
    `${repo}:/work`,
    ...volumes,
    '-w',
    '/work',
    image,
    'bash',
    '-c',
    script,
  ],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
