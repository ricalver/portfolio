/**
 * The call return app (ADR 0044) from the browser phone: it hangs up, then calls the phone back
 * through the SIP bridge on the same connection, and the phone rings with Answer and Decline.
 *
 * Needs the voice stack (`pnpm call:up`), and runs with `pnpm e2e:call`.
 *
 * Variations: Chromium and Firefox. WebKit has no fake microphone to answer with.
 *
 * @packageDocumentation
 */

import { expect, test as base } from '@portfolio/e2e/fixtures';
import { audioPaths, CallListener, installCallAudio } from '@portfolio/e2e/fixtures/call-audio';
import { PhoneWidget } from '@portfolio/e2e/fixtures/phone-widget';
import { newVisitor } from '@portfolio/e2e/fixtures/visitor';
import { callbackSettings } from '@portfolio/config/voice';

const delay = callbackSettings.minDelaySeconds;

const test = base.extend<{ phone: PhoneWidget }>({
  // The site limits calls per visitor, so each test is a visitor of its own.
  extraHTTPHeaders: async ({}, use) => use(newVisitor()),
  phone: async ({ page }, use) => {
    await installCallAudio(page);
    // The shortest delay the bridge allows, as if picked in Settings on an earlier visit.
    await page.addInitScript((seconds) => {
      localStorage.setItem('sip-phone:call-return-delay', String(seconds));
    }, delay);
    // JsSIP's own log, printed when a test fails, shows what it made of the callback.
    await page.addInitScript(() => localStorage.setItem('debug', 'JsSIP:*'));
    const sipLog: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('JsSIP')) sipLog.push(message.text().slice(0, 600));
    });
    const phone = new PhoneWidget(page);
    await use(phone);
    if (test.info().status !== test.info().expectedStatus) console.warn(sipLog.join('\n'));
    if (await phone.hangUp.isVisible()) await phone.hangUp.click();
  },
});

test.describe('the call return app @sip', () => {
  /** Calls the app, hears it out, and waits for its callback to ring. */
  async function untilItRings(phone: PhoneWidget) {
    await phone.callApp(callbackSettings.extension);
    await phone.expectConnected();
    await expect(phone.status).toHaveText('It hung up. Waiting for the callback…', {
      timeout: 30_000,
    });
    await expect(phone.status).toHaveText('Calling you back…', { timeout: (delay + 15) * 1000 });
  }

  /**
   * Steps:
   * 1. Call the app; it answers, says it will call back, and hangs up.
   * 2. Wait for the callback to ring, and answer it.
   * 3. Check the callback's audio runs through the TURN relay and the app speaks.
   * 4. The app hangs up; recent calls hold both calls, the callback marked as one.
   */
  test('calls the phone back, which answers through the relay', async ({ page, phone }) => {
    await untilItRings(phone);
    await phone.answer.click();
    await phone.expectConnected();
    const listener = await CallListener.start(page);
    await listener.promptToEnd();
    // Firefox still reports the first call's closed connection; both went through the relay.
    const paths = await audioPaths(page);
    expect(paths.length).toBeGreaterThan(0);
    expect(
      paths.every((path) => path === 'relay'),
      paths.join(', '),
    ).toBe(true);
    await expect(phone.status).toHaveText('The other side hung up.', { timeout: 30_000 });
    const recent = page.getByRole('region', { name: 'Recent calls' });
    await expect(recent.getByRole('button', { name: /^Callback from / })).toHaveCount(1);
  });

  test('stops ringing when the visitor declines', async ({ phone }) => {
    await untilItRings(phone);
    await phone.decline.click();
    await expect(phone.status).toHaveText('Call ended.');
    await expect(phone.answer).toBeHidden();
  });
});
