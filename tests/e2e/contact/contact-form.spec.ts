/**
 * The contact form with and without JavaScript: labels and input types, live errors as the
 * visitor types, errors and focus on Send, success and reset, injection guards, and keeping
 * text after a rejected send.
 *
 * Every test opens `/contact` first and drives the form through the {@link ContactPage} page
 * object, which finds fields by their labels the way a visitor or screen reader would.
 * Errors are checked through each field's accessible description (the text a screen reader
 * reads with the field), so a test fails if the error is not wired to its field.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation). The last group runs with JavaScript turned off,
 * where the server does all the checking.
 *
 * @packageDocumentation
 */

import { expect, newVisitor, test, validMessage } from '@portfolio/e2e/fixtures';
import type { ContactPage } from '@portfolio/e2e/fixtures/contact-page';

// The endpoint limits each visitor, so every test is a visitor of its own.
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(newVisitor());
});

test.describe('contact form', () => {
  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  /**
   * Steps:
   * 1. Find each field by its label.
   * 2. Check the name and email fields' autocomplete hints and the email input type, which
   *    give phones the right keyboard and let browsers fill them in.
   * 3. Check the job posting link is a URL input (a phone shows a keyboard with / and .com).
   * 4. Check the message box is visible and Send is enabled.
   */
  test('every field has a visible label and the right input type', async ({ contactPage }) => {
    await expect(contactPage.name).toHaveAttribute('autocomplete', 'name');
    await expect(contactPage.email).toHaveAttribute('type', 'email');
    await expect(contactPage.email).toHaveAttribute('autocomplete', 'email');
    await expect(contactPage.jobUrl).toHaveAttribute('type', 'url');
    await expect(contactPage.message).toBeVisible();
    await expect(contactPage.submit).toBeEnabled();
  });

  /**
   * Steps:
   * 1. Press Send with every field empty.
   * 2. Check focus moved to the name field and it is marked invalid.
   * 3. Check each field's description carries its own error.
   */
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

  /**
   * Steps:
   * 1. Fill a valid name and an invalid email, leave the message empty.
   * 2. Press Send.
   * 3. Check focus skips the valid name and lands on the email, which shows its error.
   */
  test('focus goes to the first field that is still wrong', async ({ contactPage }) => {
    await contactPage.fill({ name: validMessage.name, email: 'not-an-email' });
    await contactPage.submit.click();

    await expect(contactPage.email).toBeFocused();
    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });

  /**
   * Steps:
   * 1. Press Send on the empty form so every field shows an error.
   * 2. Fill the name with a valid value.
   * 3. Check the name error clears straight away while the email error stays.
   */
  test('fixing a field clears its error', async ({ contactPage }) => {
    await contactPage.submit.click();
    await expect(contactPage.name).toHaveAttribute('aria-invalid', 'true');

    await contactPage.name.fill(validMessage.name);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
    await expect(contactPage.email).toHaveAttribute('aria-invalid', 'true');
  });

  /**
   * Steps:
   * 1. Fill all three fields with valid text and press Send.
   * 2. Check the status line announces the message was sent.
   * 3. Check the fields are empty again.
   */
  test('a valid message is accepted and the form resets', async ({ contactPage }) => {
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message was sent/i);
    await expect(contactPage.name).toHaveValue('');
    await expect(contactPage.message).toHaveValue('');
  });

  /**
   * Steps:
   * 1. Fill every field, including a job posting link, and start listening for the request
   *    to `/api/contact`.
   * 2. Press Send.
   * 3. Check the browser posted JSON with exactly the four fields, and the endpoint answered
   *    200. (The endpoint's JSON answers are checked in `api/contact.spec.ts`; Chromium does
   *    not always hand a test the body of a fetch the page has already read.)
   */
  test('Send posts the form as JSON to the contact endpoint', async ({ contactPage, page }) => {
    const jobUrl = 'https://example.com/jobs/123';
    await contactPage.fill({ ...validMessage, jobUrl });
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/contact')),
      contactPage.submit.click(),
    ]);

    const request = response.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['content-type']).toBe('application/json');
    expect(request.postDataJSON()).toEqual({ ...validMessage, jobUrl });
    expect(response.status()).toBe(200);
    await expect(contactPage.status).toHaveText(/your message was sent/i);
  });

  /**
   * Steps:
   * 1. Fill a valid form with a `javascript:` job link and press Send.
   * 2. Check the link field is flagged and focused, and nothing was posted.
   * 3. Clear the link (it is optional) and press Send again; check it is sent.
   */
  test('a job link must be a web address, and can be left empty', async ({ contactPage, page }) => {
    const posts: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/api/contact')) posts.push(r.url());
    });
    await contactPage.fill({ ...validMessage, jobUrl: 'javascript:alert(1)' });
    await contactPage.submit.click();

    await expect(contactPage.jobUrl).toHaveAttribute('aria-invalid', 'true');
    await expect(contactPage.jobUrl).toBeFocused();
    await expect(contactPage.jobUrl).toHaveAccessibleDescription(/starts with https:\/\//);
    expect(posts).toEqual([]);

    await contactPage.jobUrl.fill('');
    await contactPage.submit.click();
    await expect(contactPage.status).toHaveText(/your message was sent/i);
  });

  /**
   * Steps:
   * 1. Fill the form with valid text.
   * 2. Press Ctrl+Enter in the message box.
   * 3. Check the message is sent.
   *
   * Skipped on the two phone projects, which have no Ctrl key.
   */
  test('Ctrl+Enter in the message sends the form', async ({ contactPage, isMobile }) => {
    test.skip(isMobile, 'Phones have no Ctrl key.');
    await contactPage.fill(validMessage);
    await contactPage.message.press('Control+Enter');

    await expect(contactPage.status).toHaveText(/your message was sent/i);
  });

  /**
   * Steps:
   * 1. Fill a message that is only long enough because of its leading and trailing spaces.
   * 2. Press Send.
   * 3. Check the message is rejected as too short and gets focus.
   */
  test('surrounding spaces do not count towards the minimum length', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, message: '   short    ' });
    await contactPage.submit.click();

    await expect(contactPage.message).toBeFocused();
    await expect(contactPage.message).toHaveAccessibleDescription(/at least 10 characters/);
  });
});

// Live checking: errors appear while the visitor types, before they press Send.
test.describe('contact form when sending fails', () => {
  // The browser logs the 500 answer itself as a console error; that one is expected.
  test.use({ allowedConsoleErrors: [/status of 500/] });

  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  /**
   * Steps:
   * 1. Answer the next post to `/api/contact` with a 500, as if delivery failed.
   * 2. Send a valid message.
   * 3. Check the visitor is told to try again and their text is still there.
   */
  test('a failed send keeps the text and says what to do', async ({ contactPage, page }) => {
    await page.route('**/api/contact', (route) =>
      route.fulfill({ status: 500, json: { status: 'failed' } }),
    );
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/did not send\. Try again/);
    await expect(contactPage.message).toHaveValue(validMessage.message);
  });
});

test.describe('contact form live checking', () => {
  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  /** Types text key by key, as a visitor would, so the form reacts to each keystroke. */
  async function typeInto(
    contactPage: ContactPage,
    field: 'name' | 'email' | 'message',
    text: string,
  ) {
    await contactPage[field].pressSequentially(text);
  }

  /**
   * Steps:
   * 1. Type "Jane1" into the name, one key at a time.
   * 2. Without pressing Send or leaving the field, check the characters error is showing.
   * 3. Press Backspace and check the error clears.
   */
  test('a character that is not allowed is flagged as it is typed', async ({ contactPage }) => {
    await typeInto(contactPage, 'name', 'Jane1');
    await expect(contactPage.name).toHaveAttribute('aria-invalid', 'true');
    await expect(contactPage.name).toHaveAccessibleDescription(/letters, spaces, hyphens/);

    await contactPage.name.press('Backspace');
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });

  /**
   * Steps:
   * 1. Type "<b>hi</b>" into the message.
   * 2. Check the HTML error shows at once, even though the message is also still too short.
   */
  test('an HTML tag in the message is flagged as it is typed', async ({ contactPage }) => {
    await typeInto(contactPage, 'message', '<b>hi</b>');
    await expect(contactPage.message).toHaveAccessibleDescription(/Remove HTML tags/);
  });

  /**
   * Steps:
   * 1. Type `jane@` into the email and check there is no error yet: it is still being typed.
   * 2. Press Tab to leave the field and check the address error appears.
   * 3. Go back, type "example.com", and check the error clears as soon as the address is valid.
   */
  test('an unfinished email waits until the field is left, then updates live', async ({
    contactPage,
  }) => {
    await typeInto(contactPage, 'email', 'jane@');
    await expect(contactPage.email).not.toHaveAttribute('aria-invalid');

    await contactPage.email.press('Tab');
    await expect(contactPage.email).toHaveAttribute('aria-invalid', 'true');
    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);

    await typeInto(contactPage, 'email', 'example.com');
    await expect(contactPage.email).not.toHaveAttribute('aria-invalid');
  });

  /**
   * Steps:
   * 1. Click into the name and press Tab without typing anything.
   * 2. Check the name shows no error: passing through a field is not a mistake.
   */
  test('tabbing through an empty field stays quiet', async ({ contactPage }) => {
    await contactPage.name.click();
    await contactPage.name.press('Tab');
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });
});

// Injection payloads typed into the real form. The unit tests cover the full list; these prove the
// rules reach the page and that error text is shown as text, never run as HTML.
test.describe('contact form injection guards', () => {
  test.beforeEach(async ({ contactPage }) => {
    await contactPage.goto();
  });

  /**
   * Steps:
   * 1. Fill a valid form, but with an `<img onerror>` payload as the name.
   * 2. Press Send.
   * 3. Check the name gets focus and the characters error, and nothing was sent.
   */
  test('a name carrying HTML is rejected beside the name field', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, name: '<img src=x onerror=alert(1)>' });
    await contactPage.submit.click();

    await expect(contactPage.name).toBeFocused();
    await expect(contactPage.name).toHaveAccessibleDescription(/letters, spaces, hyphens/);
    await expect(contactPage.status).not.toHaveText(/your message was sent/i);
  });

  /**
   * Steps:
   * 1. Fill the email with an address followed by a line break and a `Bcc:` header.
   * 2. Check the browser stripped the line break but kept the rest.
   * 3. Press Send and check the email is rejected as an invalid address.
   */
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

  /**
   * Steps:
   * 1. Listen for any alert dialog, which would mean a script ran.
   * 2. Fill a message containing a `<script>` tag and press Send.
   * 3. Check the message shows the exact HTML error text, with `<b>` and `<a>` as text.
   * 4. Check no dialog opened.
   */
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

  /**
   * Steps:
   * 1. Fill a message with a right-to-left override (U+202E) that disguises `.exe` as `.pdf`.
   * 2. Press Send.
   * 3. Check the message shows the text direction error.
   */
  test('a message with a hidden text direction character is rejected', async ({ contactPage }) => {
    await contactPage.fill({ ...validMessage, message: 'Invoice attached: report\u202Efdp.exe' });
    await contactPage.submit.click();

    await expect(contactPage.message).toHaveAccessibleDescription(/text direction/);
  });

  /**
   * Steps:
   * 1. Fill a name with an accent and a curly apostrophe, and a message using `<` and `>`
   *    as maths, not tags.
   * 2. Press Send.
   * 3. Check it is sent: the guards must not block ordinary text.
   */
  test('names from other languages and plain-text maths are accepted', async ({ contactPage }) => {
    await contactPage.fill({
      name: 'Seán O’Brien',
      email: validMessage.email,
      message: 'If 2 < 3 and 5 > 4, I <3 your test suite.',
    });
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message was sent/i);
  });
});

test.describe('contact form without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  /**
   * Steps:
   * 1. With JavaScript off, fill a valid name, an invalid email and a short message.
   * 2. Press Send, which posts the form to the server and reloads the page.
   * 3. Check the server's errors sit beside the email and message, and the name is fine.
   */
  test('the server validates and shows the same errors', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill({ name: validMessage.name, email: 'not-an-email', message: 'hi' });
    await contactPage.submit.click();

    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.message).toHaveAccessibleDescription(/at least 10 characters/);
    await expect(contactPage.name).not.toHaveAttribute('aria-invalid');
  });

  /**
   * Steps:
   * 1. With JavaScript off, fill a valid form except for the email.
   * 2. Press Send.
   * 3. Check the error shows and all three fields still hold what was typed.
   */
  test('a rejected send keeps what the visitor typed', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill({ ...validMessage, email: 'not-an-email' });
    await contactPage.submit.click();

    await expect(contactPage.email).toHaveAccessibleDescription(/name@example\.com/);
    await expect(contactPage.name).toHaveValue(validMessage.name);
    await expect(contactPage.email).toHaveValue('not-an-email');
    await expect(contactPage.message).toHaveValue(validMessage.message);
  });

  /**
   * Steps:
   * 1. With JavaScript off, fill an HTML name and a message with a script tag.
   * 2. Press Send.
   * 3. Check the server shows the same errors the browser would.
   */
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

  /**
   * Steps:
   * 1. With JavaScript off, fill a valid form and press Send.
   * 2. Check the status line says the message was sent.
   */
  test('the server accepts a valid message', async ({ contactPage }) => {
    await contactPage.goto();
    await contactPage.fill(validMessage);
    await contactPage.submit.click();

    await expect(contactPage.status).toHaveText(/your message was sent/i);
  });
});
