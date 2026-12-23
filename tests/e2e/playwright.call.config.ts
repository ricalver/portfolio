/**
 * Playwright configuration for real calls from the browser phone to the IVR (`pnpm e2e:call`).
 * It has a config of its own because it needs the whole voice stack from `pnpm call:up`: the site
 * image built with the phone on, the SIP bridge, the TURN relay and Asterisk.
 *
 * @packageDocumentation
 */

import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: './call',
  outputDir: './test-results/call',
  // One call at a time: the IVR's log is how a test sees its own call.
  workers: 1,
  forbidOnly: ci,
  // No retries: a flaky test is a bug to fix, not to hide.
  retries: 0,
  // A call has to sit through the IVR's spoken prompts.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: ci
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report/call' }], ['list']]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/call' }]],
  use: {
    // The `web` service in compose.yaml.
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:8080',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            // Answers the microphone prompt with a made-up device.
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
          ],
        },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: {
          firefoxUserPrefs: {
            // The same: allow the microphone, and make it a made-up one.
            'media.navigator.permission.disabled': true,
            'media.navigator.streams.fake': true,
            // The local relay is on 127.0.0.1, which Firefox leaves out of ICE by default.
            'media.peerconnection.ice.loopback': true,
          },
        },
      },
    },
  ],
});
