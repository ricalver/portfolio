import AxeBuilder from '@axe-core/playwright';
import { test as base } from '@playwright/test';
import { ContactPage } from './contact-page';

interface Fixtures {
  contactPage: ContactPage;
  makeAxeBuilder: () => AxeBuilder;
}

export const test = base.extend<Fixtures>({
  contactPage: async ({ page }, use) => {
    await use(new ContactPage(page));
  },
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
