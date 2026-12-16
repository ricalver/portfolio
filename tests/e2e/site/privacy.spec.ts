/**
 * Privacy `@smoke`: no page shows an email address, a phone number, or a `mailto:` or `tel:`
 * link. Guards against copying contact details from the resume.
 *
 * @packageDocumentation
 */

import { expect, sitePages, test } from '../fixtures';

// CLAUDE.md privacy rule: the site never shows the owner's email address or phone number.
// These checks guard against a copy-paste from the resume.
const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const phonePattern = /\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/;
// Example addresses in form placeholders are the only allowed matches.
const allowedEmails = new Set(['jane@example.com', 'name@example.com']);

test.describe('privacy @smoke', () => {
  for (const sitePage of sitePages) {
    test(`${sitePage.name} has no email address, phone number, mailto or tel link`, async ({
      page,
    }) => {
      await page.goto(sitePage.path);

      await expect(page.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(0);

      const html = await page.content();
      const emails = (html.match(emailPattern) ?? []).filter(
        (match) => !allowedEmails.has(match.replace(/…$/, '')),
      );
      expect(emails).toEqual([]);
      expect(await page.locator('body').innerText()).not.toMatch(phonePattern);
    });
  }
});
