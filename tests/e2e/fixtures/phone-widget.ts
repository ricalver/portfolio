/**
 * Page object for the browser phone, the widget in the corner of the page.
 *
 * @packageDocumentation
 */

import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** The phone, by the names a visitor or a screen reader finds its parts by. */
export class PhoneWidget {
  /** The corner button that opens the phone. */
  readonly open: Locator;
  /** The button that places the call. */
  readonly call: Locator;
  /** The button that stops the call before it is answered. */
  readonly cancel: Locator;
  /** The button that ends it. */
  readonly hangUp: Locator;
  /** Answers an app's callback while it rings (ADR 0044). */
  readonly answer: Locator;
  /** Turns an app's callback down. */
  readonly decline: Locator;
  /** The live region that announces where the call is. */
  readonly status: Locator;
  /** The keys sent during the call. */
  readonly keysSent: Locator;
  private readonly dialPad: Locator;
  private readonly problem: Locator;
  private readonly address: Locator;

  /** The page's console errors, to say why a call failed. */
  private readonly errors: string[] = [];

  /** @param page - The Playwright page to drive. */
  constructor(readonly page: Page) {
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        this.errors.push(message.text().slice(0, 300));
      }
    });
    const panel = page.getByRole('region', { name: 'IVR demo' });
    this.open = page.getByRole('button', { name: 'Open the phone' });
    this.call = panel.getByRole('button', { name: 'Call', exact: true });
    this.cancel = panel.getByRole('button', { name: 'Cancel' });
    this.hangUp = panel.getByRole('button', { name: 'Hang up' });
    this.answer = panel.getByRole('button', { name: 'Answer', exact: true });
    this.decline = panel.getByRole('button', { name: 'Decline', exact: true });
    this.address = panel.getByRole('combobox', { name: 'Address' });
    // The banner that says why a call failed.
    this.problem = panel.getByRole('alert');
    // An <output> has the status role too, so the call's status is the one that isn't it.
    this.keysSent = panel.getByRole('status', { name: 'Keys sent' });
    this.status = panel.getByRole('status').and(page.locator('p'));
    this.dialPad = panel.getByRole('group', { name: 'Dial pad' });
  }

  /** Opens the home page and the phone, and calls the IVR, the address it starts with. */
  async callIvr() {
    await this.page.goto('/');
    await this.open.click();
    await this.call.click();
  }

  /**
   * Opens the home page and the phone, and calls another demo app on the same bridge.
   *
   * @param user - The app's extension, such as `callback`.
   */
  async callApp(user: string) {
    await this.page.goto('/');
    await this.open.click();
    const ivr = await this.address.inputValue();
    await this.address.fill(ivr.replace(/^[^@]+@/, `${user}@`));
    // Leaving the field closes its list of apps, which can cover the Call button. Escape would
    // minimize the phone.
    await this.address.press('Tab');
    await this.call.click();
  }

  /** Waits until the call is answered. */
  async expectConnected() {
    try {
      await expect(this.status).toHaveText('Connected', { timeout: 20_000 });
    } catch (error) {
      // Say why the phone gave up, which the status alone doesn't.
      const shown = await this.problem.allInnerTexts().catch(() => []);
      const why = shown.length === 0 ? 'no reason shown' : shown.join(' | ');
      throw new Error(
        [
          String(error),
          `The phone said: ${why}`,
          `Its SIP, from the call history: ${await this.lastCallSip()}`,
          `Console errors and warnings: ${this.errors.join(' | ') || 'none'}`,
        ].join('\n'),
        { cause: error },
      );
    }
  }

  /**
   * The first line of each SIP message of the last call, from the phone's call history, which
   * is already cleaned of addresses and secrets.
   */
  private async lastCallSip(): Promise<string> {
    const stored = await this.page
      .evaluate(() => sessionStorage.getItem('sip-phone:history'))
      .catch(() => null);
    try {
      const [last] = JSON.parse(stored ?? '[]') as Array<{
        log: Array<{ direction: string; text: string }>;
      }>;
      if (last === undefined) return 'none kept';
      // Each message's first line, and the SDP lines that decide whether its media fits.
      const media =
        /^(m=|a=(rtpmap|setup|group|mid|rtcp-mux|sendrecv|sendonly|recvonly|inactive|ice-options))/;
      return last.log
        .map(({ direction, text }) => {
          const [first = '', ...rest] = text.split('\n');
          const sdp = rest.filter((line) => media.test(line)).join(' ');
          return `${direction} ${first}${sdp === '' ? '' : ` [${sdp}]`}`;
        })
        .join(' / ');
    } catch {
      return 'unreadable';
    }
  }

  /**
   * Presses keys on the dial pad, one after the other.
   *
   * @param keys - Such as `12#`.
   */
  async press(keys: string) {
    for (const key of keys) {
      await this.dialPad.getByRole('button', { name: key, exact: true }).click();
    }
  }
}
