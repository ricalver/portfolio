/**
 * Playwright configuration: browser projects, the production web server, and failure
 * artifacts (traces, screenshots and video, kept only when a test fails).
 *
 * @packageDocumentation
 */

import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env.CI);
const port = 3100;
// Point the suite at another deployment (for example the live site for @smoke) with BASE_URL.
const externalBaseUrl = process.env.BASE_URL;
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${port}`;

// Visual baselines are rendered on Linux (CI, or `pnpm e2e:docker` locally) so fonts and
// anti-aliasing match. Other platforms skip the visual projects rather than compare against
// pixels they cannot reproduce.
const runVisual = process.platform === 'linux' || Boolean(process.env.PW_VISUAL);

const functional = /(site|contact|a11y)\/.*\.spec\.ts/;
const visual = /visual\/.*\.spec\.ts/;
// Endpoint tests send HTTP requests directly, with no browser, so they run once.
const api = /api\/.*\.spec\.ts/;

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: ci,
  // No retries: a flaky test is a bug to fix, not to hide.
  retries: 0,
  ...(ci ? { workers: 2 } : {}),
  reporter: ci
    ? [['github'], ['html', { open: 'never' }], ['dot']]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  expect: {
    // No tolerance at all: baselines and CI render in the same image, so any diff is a real change.
    // maxDiffPixelRatio 0.01 let a whole new footer link through, and the default per-pixel
    // color threshold (0.2) missed a 6px break in a light gray line.
    toHaveScreenshot: { animations: 'disabled', threshold: 0 },
  },
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFileName}/{projectName}/{arg}{ext}',
  projects: [
    { name: 'chromium', testMatch: functional, use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testMatch: functional, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testMatch: functional, use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', testMatch: functional, use: { ...devices['Pixel 7'] } },
    { name: 'mobile-safari', testMatch: functional, use: { ...devices['iPhone 15'] } },
    { name: 'api', testMatch: api },
    ...(runVisual
      ? [
          { name: 'visual-desktop', testMatch: visual, use: { ...devices['Desktop Chrome'] } },
          { name: 'visual-mobile', testMatch: visual, use: { ...devices['Pixel 7'] } },
        ]
      : []),
  ],
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          // Node directly, not through pnpm, so stopping the command stops the server too.
          command: 'node ../../apps/web/scripts/serve-standalone.mjs',
          // The production build fails every send without an inbox; tests must never email.
          // Test runs started on /tests are simulated, so the suite never starts a GitHub job.
          env: { PORT: String(port), CONTACT_DELIVERY: 'drop', TEST_RUNS: 'simulate' },
          url: baseURL,
          reuseExistingServer: !ci,
          timeout: 120_000,
        },
      }),
});
