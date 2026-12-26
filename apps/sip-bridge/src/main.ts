/**
 * Starts the bridge with the settings from the environment and logs JSON lines to stdout.
 *
 * @packageDocumentation
 */

import { startBridge } from './bridge.ts';
import { readConfig } from './config.ts';

const config = readConfig();
if (!process.env.VOICE_TOKEN_SECRET) {
  process.stderr.write(
    'VOICE_TOKEN_SECRET is unset: a random secret is used, so no token works.\n',
  );
}
const bridge = await startBridge(config, (entry) => {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);
});
process.stdout.write(`${JSON.stringify({ event: 'listening', port: config.port })}\n`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void bridge.close().then(() => process.exit(0)));
}
