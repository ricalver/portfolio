/**
 * The contact form with and without JavaScript: labels and input types, inline errors and
 * focus, clearing errors, success and reset, and keeping text after a rejected send.
 *
 * @packageDocumentation
 */

import { expect, test, validMessage } from '../fixtures';

test.describe('contact form', () => {
  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  test('every field has a visible label and the right input type', async ({ contactPage }) => {
    await expect(contactPage.name).toHaveAttribute('autocomplete', 'name');
    await expect(contactPage.email).toHaveAttribute('type', 'email');
    await expect(contactPage.email).toHaveAttribute('autocomplete', 'email');
    await expect(contactPage.message).toBeVisible();
    await expect(contactPage.submit).toBeEnabled();
  });

  test('an empty submit shows each error beside its field and focuses the first', async ({
    contactPage,
  }) => {
    await contactPage.submit.click();

    await expect(contactPage.name).toBeFocused();
    await expect(contactPage.name).toHaveAttribute('aria-invalid', 'true');
    await expect(contactPage.name).toHaveAccessibleDescription('Enter your name.');
    await expect(contactPage.email).toHaveAccessibleDescription(/Enter your email address/);
    await expect(contactPage.message).toHaveAccessibleDescription(/at least 10 characters/);
  });

  test('focus goes to the first field that is still wrong', async ({ contactPage }) => {
    await contactPage.fill({ name: validMessage.name, email: 'not-an-email' });
    await contactPage.submit.click();

    await expect(contactPage.email).toBeFocused();
    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });

  test('fixing a field clears its error', async ({ contactPage }) => {
    await contactPage.submit.click();
    await expect(contactPage.name).toHaveAttribute('aria-invalid', 'true');

    await contactPage.name.fill(validMessage.name);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
    await expect(contactPage.email).toHaveAttribute('aria-invalid', 'true');
  });

  test('a valid message is accepted and the form resets', async ({ contactPage }) => {
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message is on its way/i);
    await expect(contactPage.name).toHaveValue('');
    await expect(contactPage.message).toHaveValue('');
  });

  test('Ctrl+Enter in the message sends the form', async ({ contactPage, isMobile }) => {
    test.skip(isMobile, 'Phones have no Ctrl key.');
    await contactPage.fill(validMessage);
    await contactPage.message.press('Control+Enter');

    await expect(contactPage.status).toHaveText(/your message is on its way/i);
  });

  test('surrounding spaces do not count towards the minimum length', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, message: '   short    ' });
    await contactPage.submit.click();

    await expect(contactPage.message).toBeFocused();
    await expect(contactPage.message).toHaveAccessibleDescription(/at least 10 characters/);
  });
});

test.describe('contact form without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the server validates and shows the same errors', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill({ name: validMessage.name, email: 'not-an-email', message: 'hi' });
    await contactPage.submit.click();

    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.message).toHaveAccessibleDescription(/at least 10 characters/);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });

  test('a rejected send keeps what the visitor typed', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill({ ...validMessage, email: 'not-an-email' });
    await contactPage.submit.click();

    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.name).toHaveValue(validMessage.name);
    await expect(contactPage.email).toHaveValue('not-an-email');
    await expect(contactPage.message).toHaveValue(validMessage.message);
  });

  test('the server accepts a valid message', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message is on its way/i);
  });
});
