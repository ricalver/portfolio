import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** Page object for /contact. Locators are role- and label-based, like a visitor would find them. */
export class ContactPage {
  readonly name: Locator;
  readonly email: Locator;
  readonly message: Locator;
  readonly submit: Locator;
  readonly status: Locator;

  constructor(readonly page: Page) {
    this.name = page.getByLabel('Your name');
    this.email = page.getByLabel('Your email');
    this.message = page.getByLabel('Message');
    this.submit = page.getByRole('button', { name: /send message|sending/i });
    this.status = page.getByRole('status');
  }

  async goto() {
    await this.page.goto('/contact');
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible();
  }

  async fill(values: { name?: string; email?: string; message?: string }) {
    if (values.name !== undefined) await this.name.fill(values.name);
    if (values.email !== undefined) await this.email.fill(values.email);
    if (values.message !== undefined) await this.message.fill(values.message);
  }
}

export const validMessage = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  message: 'Hi Richard, we have a senior SDET role on our voice platform team.',
};
