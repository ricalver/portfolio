/**
 * Navigation `@smoke`: titles, one h1 per page, repo and profile links in the header and
 * footer, header links to home page sections, old addresses, the skip link and the 404 page.
 *
 * @packageDocumentation
 */

import {
  expect,
  githubUrl,
  homeSections,
  linkedinUrl,
  repoUrl,
  sitePages,
  test,
} from '../fixtures';

test.describe('site navigation @smoke', () => {
  for (const sitePage of sitePages) {
    test(`${sitePage.name} has its title, one h1, the repo link in header and footer, and profile links`, async ({
      page,
    }) => {
      await page.goto(sitePage.path);

      await expect(page).toHaveTitle(sitePage.title);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(sitePage.heading);

      const header = page.getByRole('banner');
      const footer = page.getByRole('contentinfo');
      await expect(header.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
        'href',
        repoUrl,
      );
      await expect(footer.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
        'href',
        repoUrl,
      );
      await expect(footer.getByRole('link', { name: 'GitHub profile' })).toHaveAttribute(
        'href',
        githubUrl,
      );
      await expect(footer.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
        'href',
        linkedinUrl,
      );
    });
  }

  test('header links scroll to each home page section', async ({ page }) => {
    await page.goto('/contact');
    const mainNav = page.getByRole('navigation', { name: 'Main' });

    for (const section of homeSections) {
      await mainNav.getByRole('link', { name: section.link, exact: true }).click();
      await expect(page).toHaveURL(`/#${section.id}`);
      await expect(
        page.getByRole('heading', { level: 2, name: section.heading, exact: true }),
      ).toBeInViewport();
    }
  });

  test('Contact is marked as the current page only on /contact', async ({ page }) => {
    const mainNav = page.getByRole('navigation', { name: 'Main' });
    await page.goto('/');
    await expect(mainNav.locator('[aria-current="page"]')).toHaveCount(0);

    await mainNav.getByRole('link', { name: 'Contact' }).click();
    await expect(page).toHaveURL('/contact');
    await expect(mainNav.getByRole('link', { name: 'Contact' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('link', { name: 'Richard Calvert' }).click();
    await expect(page).toHaveURL('/');
    await expect(mainNav.locator('[aria-current="page"]')).toHaveCount(0);
  });

  for (const section of homeSections) {
    test(`the old /${section.id} address lands on its section`, async ({ page }) => {
      await page.goto(`/${section.id}`);
      await expect(page).toHaveURL(`/#${section.id}`);
      await expect(
        page.getByRole('heading', { level: 2, name: section.heading, exact: true }),
      ).toBeInViewport();
    });
  }

  test('skip link moves focus to the main content', async ({ page, browserName, isMobile }) => {
    test.skip(isMobile, 'Skip links are a keyboard feature; phones have no Tab key.');
    // WebKit on macOS skips links on Tab unless the user turns on full keyboard access; the
    // Playwright WebKit build follows that default on every platform.
    test.skip(browserName === 'webkit', 'WebKit does not Tab to links by default.');

    await page.goto('/contact');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('an unknown address shows a 404 page with a way back', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('404 Not Found');
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page).toHaveURL('/');
  });
});
