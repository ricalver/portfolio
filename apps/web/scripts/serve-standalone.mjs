// Serves the production standalone build, the same server the Docker image runs.
// Next.js leaves static assets out of .next/standalone, so copy them in first (as the Dockerfile does).
//
// The server runs in this process rather than a child process: on Windows, when Playwright stops
// its web server, a child would be left running and keep serving a stale build on the port.
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const standalone = `${app}.next/standalone/apps/web`;
const server = `${standalone}/server.js`;

if (!existsSync(server)) {
  console.error('No standalone build found. Run `pnpm build` first.');
  process.exit(1);
}

cpSync(`${app}.next/static`, `${standalone}/.next/static`, { recursive: true });
if (existsSync(`${app}public`)) cpSync(`${app}public`, `${standalone}/public`, { recursive: true });

process.env.PORT ??= '3000';
// Always set: Docker and many shells already define HOSTNAME as the machine name.
process.env.HOSTNAME = process.env.SERVE_HOST ?? '127.0.0.1';
await import(pathToFileURL(server).href);
