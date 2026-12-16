/**
 * Page object and sample data for the contact form specs.
 *
 * @packageDocumentation
 */

import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/**
 * Page object for `/contact`. Locators are role- and label-based, the way a visitor (or a
 * screen reader) finds things, so a broken label fails the test.
 */
export class ContactPage {
  /** The "Your name" field. */
  readonly name: Locator;
  /** The "Your email" field. */
  readonly email: Locator;
  /** The optional "Job posting link" field. */
  readonly jobUrl: Locator;
  /** The "Message" field. */
  readonly message: Locator;
  /** The submit button, matched in both its idle and "Sending…" states. */
  readonly submit: Locator;
  /** The polite live region that announces the result. */
  readonly status: Locator;

  /** @param page - The Playwright page to drive. */
  constructor(readonly page: Page) {
    this.name = page.getByLabel('Your name');
    this.email = page.getByLabel('Your email');
    this.jobUrl = page.getByLabel('Job posting link (optional)');
    this.message = page.getByLabel('Message');
    this.submit = page.getByRole('button', { name: /send message|sending/i });
    this.status = page.getByRole('status');
  }

  /** Opens `/contact` and waits for its heading. */
  async goto() {
    await this.page.goto('/contact');
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible();
  }

  /**
   * Fills the given fields and leaves the others as they are.
   *
   * @param values - Text for any of the fields.
   */
  async fill(values: { name?: string; email?: string; jobUrl?: string; message?: string }) {
    if (values.name !== undefined) await this.name.fill(values.name);
    if (values.email !== undefined) await this.email.fill(values.email);
    if (values.jobUrl !== undefined) await this.jobUrl.fill(values.jobUrl);
    if (values.message !== undefined) await this.message.fill(values.message);
  }
}

/** A message that passes every rule; spread it and override one field to test that field. */
export const validMessage = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  message: 'Hi Richard, we have a senior SDET role on our voice platform team.',
};
