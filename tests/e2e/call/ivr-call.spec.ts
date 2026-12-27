/**
 * Real calls from the browser phone to the sample IVR: the site's call token, SIP over WebSocket
 * through the bridge, audio through the TURN relay, and Asterisk with its speech recognition.
 * Nothing in the call is simulated except what the microphone hears.
 *
 * Each call is checked from both ends: what the browser hears, by the FFT of the received audio,
 * and what the IVR did, by its log.
 *
 * Needs the voice stack (`pnpm call:up`), and runs with `pnpm e2e:call`.
 *
 * Variations: Chromium and Firefox. WebKit has no fake microphone to answer with.
 *
 * @packageDocumentation
 */

import { expect, test as base } from '@portfolio/e2e/fixtures';
import {
  audioPaths,
  CallListener,
  installCallAudio,
  playToCall,
  whileToneToCall,
} from '@portfolio/e2e/fixtures/call-audio';
import { IvrLog, speak } from '@portfolio/e2e/fixtures/ivr-stack';
import { PhoneWidget } from '@portfolio/e2e/fixtures/phone-widget';
import { newVisitor } from '@portfolio/e2e/fixtures/visitor';

const test = base.extend<{ phone: PhoneWidget; ivrLog: IvrLog }>({
  // The site limits calls per visitor, so each test is a visitor of its own.
  extraHTTPHeaders: async ({}, use) => use(newVisitor()),
  phone: async ({ page }, use) => {
    await installCallAudio(page);
    const phone = new PhoneWidget(page);
    await use(phone);
    // A page that closes mid-call leaves the IVR talking for another half minute.
    if (await phone.hangUp.isVisible()) await phone.hangUp.click();
  },
  ivrLog: async ({}, use) => use(await IvrLog.start()),
});

test.describe('calling the IVR @sip', () => {
  /**
   * Steps:
   * 1. Call the IVR from the phone and wait for its menu to finish; the browser hears it.
   * 2. Check the audio runs through the TURN relay.
   * 3. Say "echo test". Check the IVR's log: it heard those words and chose 3 by speech, so the
   *    caller's voice got through the relay to Asterisk and to the speech recognition.
   * 4. When the echo prompt ends, send two tones, one after the other. Check by FFT that each
   *    comes back as the loudest frequency, so audio passes both ways.
   * 5. Press #. Check the IVR goes back to its menu.
   */
  test('a spoken choice reaches the IVR, and the echo test sends tones back', async ({
    page,
    phone,
    ivrLog,
  }) => {
    const echoTest = await speak('echo test');

    await phone.callIvr();
    await phone.expectConnected();
    const listener = await CallListener.start(page);
    await listener.promptToEnd();
    expect(await audioPaths(page)).toEqual(['relay']);

    await playToCall(page, echoTest);
    await expect
      .poll(() => ivrLog.notices('choice'))
      .toEqual([expect.objectContaining({ digit: '3', by: 'speech', heard: 'echo_test' })]);

    await listener.promptToEnd();
    for (const hertz of [620, 1480]) {
      await whileToneToCall(page, hertz, () => listener.expectTone(hertz));
    }

    await phone.press('#');
    await expect
      .poll(() => ivrLog.notices('menu'))
      .toContainEqual(expect.objectContaining({ from: 'echo' }));
  });

  /**
   * Steps:
   * 1. Call the IVR and, once its menu ends, press 2 on the dial pad for the keypad test.
   * 2. When the IVR has asked for digits, press 4071 and #.
   * 3. Check the phone shows every key sent, and the IVR logged the same digits in order.
   * 4. Check the browser hears the IVR read them back.
   */
  test('keys on the dial pad reach the IVR in order', async ({ page, phone, ivrLog }) => {
    await phone.callIvr();
    await phone.expectConnected();
    const listener = await CallListener.start(page);
    await listener.promptToEnd();

    await phone.press('2');
    await listener.promptToEnd();
    await phone.press('4071#');
    await expect(phone.keysSent).toHaveText('24071#');
    await expect
      .poll(() => ivrLog.notices('digits'))
      .toEqual([expect.objectContaining({ digits: '4071' })]);
    await listener.promptToEnd();
  });

  /**
   * Steps:
   * 1. Call the IVR and, once its menu ends, press 4 to join the DTMF echo app.
   * 2. Once the app has answered, press 0. Check the IVR logs the app's leg and goes back to its
   *    menu from it.
   * 3. Hang up, open the call in Recent calls, and its Flow tab.
   * 4. Check the App lane shows the IVR calling the app, the app answering, and the IVR ending
   *    the app's leg, from Asterisk's summary (ADR 0043).
   */
  test('the Flow tab draws the IVR’s call to the app that option 4 joins', async ({
    page,
    phone,
    ivrLog,
  }) => {
    await phone.callIvr();
    await phone.expectConnected();
    const listener = await CallListener.start(page);
    await listener.promptToEnd();

    await phone.press('4');
    await listener.promptToEnd();
    await phone.press('0');
    await expect
      .poll(() => ivrLog.notices('bridged'))
      .toEqual([expect.objectContaining({ status: 'ANSWER' })]);
    await expect
      .poll(() => ivrLog.notices('menu'))
      .toContainEqual(expect.objectContaining({ from: 'dtmf-echo' }));
    await phone.hangUp.click();
    await expect(phone.status).toHaveText('Call ended.');

    const recent = page.getByRole('region', { name: 'Recent calls' });
    await recent.getByRole('button', { expanded: false }).first().click();
    // The log holds Asterisk's summaries, which the ladder draws from.
    await recent.getByRole('tab', { name: 'Logs' }).click();
    await expect(recent.getByRole('tabpanel')).toContainText(
      'Content-Type: application/x-ivr-app-leg',
    );
    await recent.getByRole('tab', { name: 'Flow' }).click();
    const ladder = recent.getByRole('list', { name: /SIP flow/ });
    // Every arrow, so a failure shows the whole ladder.
    await expect
      .poll(() => ladder.getByRole('button').allTextContents())
      .toEqual(
        expect.arrayContaining([
          expect.stringMatching(/INVITE, Asterisk to App$/),
          expect.stringMatching(/200 OK, App to Asterisk$/),
          expect.stringMatching(/BYE, Asterisk to App$/),
        ]),
      );
  });

  /**
   * Steps:
   * 1. Call the IVR, wait for the answer, and hang up.
   * 2. Check the IVR logs the hang-up.
   * 3. Check the phone is ready for another call and didn't place one by itself: the Call button
   *    takes Hang up's place, and once took its click too.
   */
  test('hanging up ends the call and does not redial', async ({ page, phone, ivrLog }) => {
    let tokensIssued = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/voice/token') tokensIssued += 1;
    });

    await phone.callIvr();
    await phone.expectConnected();
    await phone.hangUp.click();

    await expect.poll(() => ivrLog.notices('hangup')).toHaveLength(1);
    await expect(phone.status).toHaveText('Call ended.');
    await expect(phone.call).toBeEnabled();
    expect(await ivrLog.answers()).toHaveLength(1);
    expect(tokensIssued).toBe(1);
  });

  /**
   * Steps:
   * 1. Give the phone a relay address where nothing listens, and call.
   * 2. Check the phone gives up by itself and offers to call again.
   * 3. Check the IVR never got the call: without a relay it would have been a silent one.
   */
  test('a call without a working relay ends before it reaches the IVR', async ({
    page,
    phone,
    ivrLog,
  }) => {
    await page.route('**/api/voice/token', async (route) => {
      const response = await route.fetch();
      const session = await response.json();
      for (const server of session.iceServers) server.urls = ['turn:127.0.0.1:3479?transport=udp'];
      await route.fulfill({ response, json: session });
    });

    await phone.callIvr();
    // Before an answer, the call can only be cancelled.
    await expect(phone.cancel).toBeVisible();
    // The phone waits 8 seconds for a relay address.
    await expect(phone.call).toBeEnabled({ timeout: 20_000 });
    await expect(phone.status).not.toHaveText('Call ended.');
    expect(await ivrLog.answers()).toEqual([]);
  });
});
