/**
 * Playwright configuration for the security tests: HTTP requests straight to the site's
 * endpoints, with no browser, against the production build on the same port as the e2e suite.
 *
 * They only ever target this project's own stack: the local production build by default, or
 * another deployment of this site given as BASE_URL.
 *
 * @packageDocumentation
 */

import { defineConfig } from '@playwright/test';

const ci = Boolean(process.env.CI);
const port = 3100;
const externalBaseUrl = process.env.BASE_URL;
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: true,
  forbidOnly: ci,
  // No retries: a flaky test is a bug to fix, not to hide.
  retries: 0,
  ...(ci ? { workers: 2 } : {}),
  reporter: ci ? [['github'], ['dot']] : [['list']],
  use: { baseURL },
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          // Node directly, not through pnpm, so stopping the command stops the server too.
          command: 'node ../../apps/web/scripts/serve-standalone.mjs',
          // The production build fails every send without an inbox; tests must never email.
          env: { PORT: String(port), CONTACT_DELIVERY: 'drop' },
          url: baseURL,
          reuseExistingServer: !ci,
          timeout: 120_000,
        },
      }),
});
