/**
 * The suite's extended `test` and shared exports. Specs import everything from here.
 *
 * @packageDocumentation
 */

import AxeBuilder from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import { ContactPage } from './contact-page';

/** Fixtures added to every test on top of Playwright's own. */
export interface Fixtures {
  /** A {@link ContactPage} for the test's page. */
  contactPage: ContactPage;
  /** Returns an axe scanner preset to the WCAG 2.2 A and AA rules. */
  makeAxeBuilder: () => AxeBuilder;
  /**
   * Runs automatically in every test: answers requests for the GitHub profile photo with a
   * local placeholder, so no test depends on the network or on
   * whatever photo is on GitHub today (the visual baselines would break every time it changed).
   */
  stubPhoto: void;
  /**
   * Runs automatically in every test: answers `/badges/ci.svg` with a fixed SVG, so tests
   * never depend on GitHub or on the latest CI result, and screenshots stay the same.
   */
  stubBadge: void;
  /**
   * Console errors a test expects, such as the browser's own "404" line on the not-found
   * page. Set it for a group of tests with `test.use({ allowedConsoleErrors: [/404/] })`.
   */
  allowedConsoleErrors: RegExp[];
  /**
   * Runs automatically in every test: records every console error and uncaught page error,
   * and fails the test at the end if there was any that `allowedConsoleErrors` does not
   * cover. React reports hydration mismatches and render problems this way. Anything the
   * site's Content-Security-Policy would block counts as an error too.
   */
  failOnConsoleErrors: void;
}

/** The fixed badge served in place of the CI status badge. */
export const placeholderBadge = fileURLToPath(new URL('./ci-badge.svg', import.meta.url));

/** The placeholder served in place of the profile photo. */
export const placeholderPhoto = fileURLToPath(new URL('./portrait.png', import.meta.url));

/**
 * Safari logs this error on every page while the Content-Security-Policy is Report-Only and names
 * no report address (ADR 0033). It says nothing about the page; remove it once the policy is
 * enforced.
 */
const reportOnlyNotice =
  /^The Content Security Policy '.*' was delivered in report-only mode, but does not specify a 'report-to'/;

/**
 * Playwright's `test` with this suite's {@link Fixtures}. Import `test` and `expect` from
 * here, never from `@playwright/test`, so every spec gets the same setup.
 */
export const test = base.extend<Fixtures>({
  contactPage: async ({ page }, use) => {
    await use(new ContactPage(page));
  },
  stubPhoto: [
    async ({ page }, use) => {
      // Only the GitHub photo; the site's own images (the header icon) load as normal.
      await page.route(
        (url) =>
          url.pathname === '/_next/image' &&
          (url.searchParams.get('url') ?? '').startsWith('https://avatars.githubusercontent.com/'),
        (route) => route.fulfill({ path: placeholderPhoto, contentType: 'image/png' }),
      );
      await use();
    },
    { auto: true },
  ],
  stubBadge: [
    async ({ page }, use) => {
      await page.route('**/badges/ci.svg', (route) =>
        route.fulfill({ path: placeholderBadge, contentType: 'image/svg+xml' }),
      );
      await use();
    },
    { auto: true },
  ],
  allowedConsoleErrors: [[], { option: true }],
  failOnConsoleErrors: [
    async ({ page, allowedConsoleErrors }, use) => {
      const errors: string[] = [];
      const record = (text: string) => {
        if (reportOnlyNotice.test(text)) return;
        if (!allowedConsoleErrors.some((pattern) => pattern.test(text))) errors.push(text);
      };
      page.on('console', (message) => {
        if (message.type() === 'error') record(message.text());
      });
      page.on('pageerror', (error) => record(`Uncaught: ${error.message}`));
      // The policy is Report-Only, which browsers log below error level, so raise it to one.
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          console.error(`CSP violation: ${event.effectiveDirective} ${event.blockedURI}`);
        });
      });

      await use();

      expect(errors, 'console errors during the test').toEqual([]);
    },
    { auto: true },
  ],
  makeAxeBuilder: async ({ page }, use) => {
    await use(() =>
      new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']),
    );
  },
});

export { expect } from '@playwright/test';
export { sitePages, homeSections, repoUrl, githubUrl, linkedinUrl } from './pages';
export type { SitePage } from './pages';
export { validMessage } from './contact-page';
export { newVisitor } from './visitor';
