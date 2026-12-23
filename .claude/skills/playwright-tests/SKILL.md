---
name: playwright-tests
description: How to write Playwright tests in this repo (locators, fixtures, tags, no sleeps, WebRTC fake media). Use when adding or changing anything under tests/e2e/.
---

# Writing Playwright tests here

## Layout

- Specs: `tests/e2e/<area>/<name>.spec.ts` (areas: `site`, `contact`, `call`, `a11y`, `visual`).
- Shared fixtures and page objects: `tests/e2e/fixtures/`. Extend the base `test` with fixtures instead of `beforeEach` copy-paste.

## Rules

1. **Locators:** `getByRole`, `getByLabel`, `getByText` in that order of preference. A CSS selector needs a comment saying why no accessible locator works (that is often a UI bug to report).
2. **Waiting:** never `waitForTimeout`. Use web-first assertions (`await expect(locator).toBeVisible()`), `expect.poll` for non-DOM state, or wait for a specific response.
3. **Independence:** each test sets up its own state and can run alone and in parallel.
4. **Tags:** in the describe title, e.g. `test.describe('contact form @smoke', ...)`. `@smoke` runs after every deploy against the live site, so smoke tests must be read-only or use the test-mode contact endpoint.
5. **Accessibility:** every page spec includes an axe scan with `@axe-core/playwright` and asserts zero serious or critical violations.
6. **Traces:** config keeps traces, screenshots and video on failure only. Do not change that to make a test pass.

## WebRTC call tests (M2+)

- Specs in `tests/e2e/call/`, run by `pnpm e2e:call` with `playwright.call.config.ts` after `pnpm call:up`. Chromium and Firefox; WebKit has no fake microphone.
- What the caller says goes through `fixtures/call-audio.ts` (`playToCall`, `whileToneToCall`), and what the browser hears is checked by FFT with `CallListener`. Check the other end in the IVR's log with `IvrLog`.
- One call at a time: the log can't tell a browser's calls apart.
- Assert on UI call state (`connecting`, `in call`, `ended`) through the `aria-live` status region, not on internal JS state.
- Send DTMF through the visible dial pad buttons.

## Before you finish

Run the spec on its own, then the whole suite for its area. Report failures with the trace path. Never weaken an assertion or add a retry to make a test pass.
