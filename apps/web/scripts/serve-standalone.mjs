// Serves the production standalone build, the same server the Docker image runs.
// Next.js leaves static assets out of .next/standalone, so copy them in first (as the Dockerfile does).
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const standalone = `${app}.next/standalone/apps/web`;
const server = `${standalone}/server.js`;

if (!existsSync(server)) {
  console.error('No standalone build found. Run `pnpm build` first.');
  process.exit(1);
}

cpSync(`${app}.next/static`, `${standalone}/.next/static`, { recursive: true });
if (existsSync(`${app}public`)) cpSync(`${app}public`, `${standalone}/public`, { recursive: true });

const child = spawn(process.execPath, [server], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT ?? '3000', HOSTNAME: '127.0.0.1' },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
