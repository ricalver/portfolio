/**
 * The suite's extended `test` and shared exports. Specs import everything from here.
 *
 * @packageDocumentation
 */

import AxeBuilder from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';
import { test as base } from '@playwright/test';
import { ContactPage } from './contact-page';

/** Fixtures added to every test on top of Playwright's own. */
export interface Fixtures {
  /** A {@link ContactPage} for the test's page. */
  contactPage: ContactPage;
  /** Returns an axe scanner preset to the WCAG 2.2 A and AA rules. */
  makeAxeBuilder: () => AxeBuilder;
  /**
   * Runs automatically in every test: answers the site's image requests with a local
   * placeholder instead of the live GitHub photo, so no test depends on the network or on
   * whatever photo is on GitHub today (the visual baselines would break every time it changed).
   */
  stubPhoto: void;
}

/** The placeholder served in place of the profile photo. */
export const placeholderPhoto = fileURLToPath(new URL('./portrait.png', import.meta.url));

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
      await page.route('**/_next/image?**', (route) =>
        route.fulfill({ path: placeholderPhoto, contentType: 'image/png' }),
      );
      await use();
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
