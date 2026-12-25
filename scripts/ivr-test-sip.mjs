// Runs the SIPp test calls (pytest -m sip) with tcpdump capturing on Asterisk's interfaces, and
// stops the capture afterward, also when the tests fail. The capture is only for those tests (the
// DTMF echo test reads it), so it never runs on its own.
//   pnpm ivr:test:sip                 the SIP tests but the slow ones (needs `pnpm ivr:up` first)
//   pnpm ivr:test:sip --slow          the slow ones too, as the full CI tier does (ADR 0017)
//   pnpm ivr:test:sip -k dtmf_echo    extra pytest arguments pass through
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const compose = ['compose', '-f', 'compose.yaml', '-f', 'compose.test.yaml', '--profile', 'test'];

const args = process.argv.slice(2);
const slow = args.includes('--slow');

/** Runs `docker compose <args>` in the repo and returns its exit code. */
function dockerCompose(...args) {
  const result = spawnSync('docker', [...compose, ...args], { cwd: repo, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const started = dockerCompose('up', '-d', '--wait', 'ivr-capture');
let status = started;
try {
  if (started === 0) {
    status = dockerCompose(
      'run',
      '--rm',
      '--build',
      'ivr-tests',
      'uv',
      'run',
      'pytest',
      '-m',
      slow ? 'sip' : 'sip and not slow',
      ...args.filter((arg) => arg !== '--slow'),
    );
  }
} finally {
  const stopped = dockerCompose('stop', 'ivr-capture');
  if (status === 0) status = stopped;
}
process.exit(status);
