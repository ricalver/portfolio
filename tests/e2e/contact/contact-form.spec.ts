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

// Injection payloads typed into the real form. The unit tests cover the full list; these prove the
// rules reach the page and that error text is shown as text, never run as HTML.
test.describe('contact form injection guards', () => {
  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  test('a name carrying HTML is rejected beside the name field', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, name: '<img src=x onerror=alert(1)>' });
    await contactPage.submit.click();

    await expect(contactPage.name).toBeFocused();
    await expect(contactPage.name).toHaveAccessibleDescription(/letters, spaces, hyphens/);
    await expect(contactPage.status).not.toHaveText(/on its way/);
  });

  test('an email with a pasted header line never reaches the server intact', async ({
    contactPage,
  }) => {
    // Browsers strip line breaks from single-line inputs (exactly how differs by engine), so a
    // pasted "Bcc:" line collapses into one invalid address. Requests that skip the browser are
    // covered by the server action tests.
    await contactPage.fill({
      ...validMessage,
      email: 'jane@example.com\r\nBcc: victim@example.com',
    });
    await expect(contactPage.email).not.toHaveValue(/[\r\n]/);
    await expect(contactPage.email).toHaveValue(/Bcc: victim/);
    await contactPage.submit.click();

    await expect(contactPage.email).toBeFocused();
    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
  });

  test('a message with a script tag is rejected and the error shows as plain text', async ({
    contactPage,
    page,
  }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await contactPage.fill({ ...validMessage, message: 'Hello <script>alert(1)</script> there' });
    await contactPage.submit.click();

    await expect(contactPage.message).toBeFocused();
    await expect(contactPage.message).toHaveAccessibleDescription(
      'Remove HTML tags such as <b> or <a>; send plain text.',
    );
    expect(dialogs).toEqual([]);
  });

  test('a message with a hidden text direction character is rejected', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, message: 'Invoice attached: report\u202Efdp.exe' });
    await contactPage.submit.click();

    await expect(contactPage.message).toHaveAccessibleDescription(/text direction/);
  });

  test('names from other languages and plain-text maths are accepted', async ({ contactPage }) => {
    await contactPage.fill({
      name: 'Seán O’Brien',
      email: validMessage.email,
      message: 'If 2 < 3 and 5 > 4, I <3 your test suite.',
    });
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/on its way/);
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

  test('the server rejects the same injection payloads', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill({
      name: '<b>Jane</b>',
      email: validMessage.email,
      message: 'Hello <script>alert(1)</script> there',
    });
    await contactPage.submit.click();

    await expect(contactPage.name).toHaveAccessibleDescription(/letters, spaces, hyphens/);
    await expect(contactPage.message).toHaveAccessibleDescription(/Remove HTML tags/);
  });

  test('the server accepts a valid message', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message is on its way/i);
  });
});
