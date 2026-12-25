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
  /** The live region that announces where the call is. */
  readonly status: Locator;
  /** The keys sent during the call. */
  readonly keysSent: Locator;
  private readonly dialPad: Locator;
  private readonly problem: Locator;

  /** @param page - The Playwright page to drive. */
  constructor(readonly page: Page) {
    const panel = page.getByRole('region', { name: 'IVR demo' });
    this.open = page.getByRole('button', { name: 'Open the phone' });
    this.call = panel.getByRole('button', { name: 'Call', exact: true });
    this.cancel = panel.getByRole('button', { name: 'Cancel' });
    this.hangUp = panel.getByRole('button', { name: 'Hang up' });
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

  /** Waits until the call is answered. */
  async expectConnected() {
    try {
      await expect(this.status).toHaveText('Connected', { timeout: 20_000 });
    } catch (error) {
      // Say why the phone gave up, which the status alone doesn't.
      const shown = await this.problem.allInnerTexts().catch(() => []);
      const why = shown.length === 0 ? 'no reason shown' : shown.join(' | ');
      throw new Error(`${String(error)}\nThe phone said: ${why}`, { cause: error });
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
