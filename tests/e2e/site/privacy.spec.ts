/**
 * Privacy `@smoke`: no page shows an email address, a phone number, or a `mailto:` or `tel:`
 * link. Guards against copying contact details from the resume.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 * The test repeats for every page in `sitePages`.
 *
 * @packageDocumentation
 */

import { expect, sitePages, test } from '@portfolio/e2e/fixtures';

// The site never shows the owner's email address or phone number.
// These checks guard against a copy-paste from the resume.
const emailPattern = /[\w.+-]+@[\w-]+\.[\w.]+/g;
// On one line: the marks of a chart's axis, such as 600, 900 and 1200, each have their own.
const phonePattern = /\(?\d{3}\)?[ \u00a0.-]\d{3}[ \u00a0.-]\d{4}/;
// Example addresses in form placeholders are the only allowed matches.
const allowedEmails = new Set(['jane@example.com', 'name@example.com']);

test.describe('privacy @smoke', () => {
  for (const sitePage of sitePages) {
    /**
     * Steps (once per page):
     * 1. Open the page.
     * 2. Check there are no `mailto:` or `tel:` links.
     * 3. Search the whole HTML, hidden parts included, for anything shaped like an email
     *    address, allowing only the example addresses in form placeholders.
     * 4. Search the visible text for anything shaped like a phone number.
     */
    test(`${sitePage.name} has no email address, phone number, mailto or tel link`, async ({
      page,
    }) => {
      await page.goto(sitePage.path);

      await expect(page.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(0);

      const html = await page.content();
      const emails = (html.match(emailPattern) ?? []).filter((match) => !allowedEmails.has(match));
      expect(emails).toEqual([]);
      expect(await page.locator('body').innerText()).not.toMatch(phonePattern);
    });
  }
});
