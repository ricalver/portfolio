/**
 * Navigation `@smoke`: titles, one h1 per page, repo, profile and legal links and the CI
 * badge in the footer,
 * header links to home page sections, old addresses, smooth scrolling, the skip link,
 * the 404 page, and an address with a stray `%`.
 *
 * Variations: every test runs in all five functional projects (desktop Chromium, Firefox and
 * WebKit; Pixel 7 and iPhone 15 emulation).
 * The first test repeats for every page in `sitePages` (home, tests, contact, terms and privacy), and the old-address
 * test for every home page section. The `@smoke` tag means this file can also run against the
 * live site: `BASE_URL=https://rcalvert.dev pnpm e2e --grep @smoke`.
 *
 * @packageDocumentation
 */

import {
  expect,
  githubUrl,
  newVisitor,
  homeSections,
  linkedinUrl,
  repoUrl,
  sitePages,
  test,
} from '@portfolio/e2e/fixtures';

test.describe('site navigation @smoke', () => {
  for (const sitePage of sitePages) {
    /**
     * Steps (once per page):
     * 1. Open the page.
     * 2. Check the browser tab title and that there is exactly one h1 with the right text.
     * 3. Check the header has no "Source on GitHub" link and the footer's points at the repo.
     * 4. Check the footer links Contact and no longer carries the profile links.
     */
    test(`${sitePage.name} has its title, one h1, the repo link in the footer only, and Contact`, async ({
      page,
    }) => {
      await page.goto(sitePage.path);

      await expect(page).toHaveTitle(sitePage.title);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(sitePage.heading);

      const header = page.getByRole('banner');
      const footer = page.getByRole('contentinfo');
      await expect(header.getByRole('link', { name: 'Source on GitHub' })).toHaveCount(0);
      await expect(footer.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
        'href',
        repoUrl,
      );
      await expect(footer.getByRole('link', { name: 'Contact', exact: true })).toHaveAttribute(
        'href',
        '/contact',
      );
      await expect(footer.getByRole('link', { name: /GitHub profile|LinkedIn/ })).toHaveCount(0);
    });
  }

  /**
   * Steps:
   * 1. Open the contact page and click "Download resume (PDF)".
   * 2. Check a PDF named after the owner downloads, and that it really is a PDF.
   */
  test('the contact page downloads the resume as a PDF', async ({ page }) => {
    await page.goto('/contact');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download resume (PDF)' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('Richard-Calvert-Resume.pdf');
    const stream = await download.createReadStream();
    const first = await new Promise<Buffer>((resolve, reject) => {
      stream.once('data', (chunk) => resolve(Buffer.from(chunk)));
      stream.once('error', reject);
    });
    expect(first.subarray(0, 5).toString()).toBe('%PDF-');
  });

  /**
   * Steps:
   * 1. Open the home page and check the hero's GitHub and LinkedIn marks link the profiles.
   * 2. Open the contact page and check its GitHub and LinkedIn links do too.
   */
  test('the hero and the contact page link the GitHub and LinkedIn profiles', async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('region', { name: /Senior QA Automation Engineer/ });
    await expect(hero.getByRole('link', { name: 'GitHub profile' })).toHaveAttribute(
      'href',
      githubUrl,
    );
    await expect(hero.getByRole('link', { name: 'LinkedIn profile' })).toHaveAttribute(
      'href',
      linkedinUrl,
    );

    await page.goto('/contact');
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute(
      'href',
      githubUrl,
    );
    await expect(main.getByRole('link', { name: 'LinkedIn', exact: true })).toHaveAttribute(
      'href',
      linkedinUrl,
    );
  });

  /**
   * Steps:
   * 1. Open the home page.
   * 2. In the footer, click "terms of use": check the Terms of use page opens.
   * 3. Back in the footer, click "privacy notice": check the Privacy notice page opens.
   */
  test('the footer links the terms of use and privacy notice', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');

    await footer.getByRole('link', { name: 'terms of use' }).click();
    await expect(page).toHaveURL('/terms');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of use');

    await footer.getByRole('link', { name: 'privacy notice' }).click();
    await expect(page).toHaveURL('/privacy');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy notice');
  });

  /**
   * Steps:
   * 1. Open the home page (the `stubBadge` fixture answers the badge request).
   * 2. Check the footer's CI badge is served by the site, has loaded, and links to the
   *    workflow's runs on GitHub.
   */
  test('the footer shows the CI badge from the site, linked to the CI runs', async ({ page }) => {
    await page.goto('/');
    const badge = page.getByRole('contentinfo').getByRole('img', { name: 'CI build status' });

    await expect(badge).toHaveAttribute('src', '/badges/ci.svg');
    await expect.poll(() => badge.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(90);
    await expect(page.getByRole('link', { name: 'CI build status' })).toHaveAttribute(
      'href',
      `${repoUrl}/actions/workflows/ci.yml`,
    );
  });

  /**
   * Steps:
   * 1. Open /contact.
   * 2. For each home page section: click its link in the main navigation, check the address
   *    becomes `/#section`, and check the section's heading is on screen.
   */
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

  /**
   * Steps:
   * 1. Open the home page and scroll down to the footer.
   * 2. Check the header is still on screen, pinned to the top of the window.
   */
  test('the header stays at the top while scrolling', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
    await expect(page.getByRole('contentinfo')).toBeInViewport();

    const header = page.getByRole('banner');
    await expect(header).toBeInViewport();
    await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
  });

  /**
   * Steps:
   * 1. Turn on reduced motion (no smooth scrolling) and open /contact.
   * 2. For each home page section: click its link in the main navigation and check the
   *    section starts below the sticky header, not underneath it.
   */
  test('section links land below the sticky header', async ({ page }) => {
    // Reduced motion turns smooth scrolling off, so the jump is instant: mid-way through a
    // smooth scroll the section would still be lower down and pass for the wrong reason.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/contact');
    const header = page.getByRole('banner');
    const mainNav = page.getByRole('navigation', { name: 'Main' });

    for (const section of homeSections) {
      await mainNav.getByRole('link', { name: section.link, exact: true }).click();
      await expect(page).toHaveURL(`/#${section.id}`);
      // The section itself, the jump target, must start below the header: its heading sits
      // a little lower, so checking the heading alone would pass even with no allowance.
      const target = page.locator(`#${section.id}`);
      await expect
        .poll(async () => {
          const [h, t] = await Promise.all([header.boundingBox(), target.boundingBox()]);
          return h && t ? t.y - (h.y + h.height) : -1;
        })
        .toBeGreaterThanOrEqual(0);
    }
  });

  /**
   * Steps:
   * 1. Open the home page and check no navigation link is marked as the current page.
   * 2. Click the hero's "Get in touch" button and check the contact page opens, still
   *    with no navigation link marked (the header holds only home page sections).
   * 3. Click the site name to go home and check nothing is marked there either.
   */
  test('the hero button opens the contact page', async ({ page }) => {
    const mainNav = page.getByRole('navigation', { name: 'Main' });
    await page.goto('/');
    await expect(mainNav.locator('[aria-current="page"]')).toHaveCount(0);

    await page.getByRole('link', { name: 'Get in touch' }).click();
    await expect(page).toHaveURL('/contact');
    await expect(page.getByRole('heading', { level: 1, name: 'Let’s talk' })).toBeVisible();
    await expect(mainNav.locator('[aria-current="page"]')).toHaveCount(0);

    await page.getByRole('link', { name: 'Richard Calvert' }).click();
    await expect(page).toHaveURL('/');
    await expect(mainNav.locator('[aria-current="page"]')).toHaveCount(0);
  });

  for (const section of homeSections) {
    /**
     * Steps (once per section):
     * 1. Open the old address, such as /experience, from before the sections moved home.
     * 2. Check it redirects to `/#experience` and the section heading is on screen.
     *
     * Opening an address with a #section must jump there, not smooth-scroll: WebKit could
     * stop a smooth scroll part way while the page loaded, which made this test flaky.
     */
    test(`the old /${section.id} address lands on its section`, async ({ page }) => {
      await page.goto(`/${section.id}`);
      await expect(page).toHaveURL(`/#${section.id}`);
      await expect(
        page.getByRole('heading', { level: 2, name: section.heading, exact: true }),
      ).toBeInViewport();
    });
  }

  /**
   * Steps:
   * 1. Open /contact and press Tab once.
   * 2. Check the "Skip to content" link has focus, then press Enter.
   * 3. Check focus moved to the main content.
   *
   * Skipped on phones (no Tab key) and in WebKit, which does not Tab to links by default.
   */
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

  /**
   * Steps:
   * 1. Open the home page with motion allowed.
   * 2. Check `scroll-behavior` on <html> is `auto`, so an address with a #section jumps there.
   * 3. Click the page and check it becomes `smooth`, for in-page links from then on.
   */
  test('smooth scrolling waits for the first click or key press', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const scrollBehavior = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);

    await test.step('instant while the page loads', async () => {
      expect(await scrollBehavior()).toBe('auto');
    });
    await test.step('smooth after the visitor clicks', async () => {
      await page.getByRole('heading', { level: 1 }).click();
      await expect.poll(scrollBehavior).toBe('smooth');
    });
  });
});

test.describe('not found page @smoke', () => {
  // The browser logs the 404 response itself as a console error; that one is expected.
  test.use({ allowedConsoleErrors: [/status of 404/] });

  /**
   * Steps:
   * 1. Open an address that does not exist and check the response status is 404.
   * 2. Check the 404 heading, click "Go to the home page" and check it lands on /.
   */
  test('an unknown address shows a 404 page with a way back', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('404 Not Found');
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page).toHaveURL('/');
  });

  /**
   * On the live site this goes through Cloudflare and Caddy, which once turned such an address
   * into a 520 (ADR 0039).
   *
   * Steps:
   * 1. Request addresses with a `%` that starts no valid escape.
   * 2. Check each gets a client error, not a server error.
   */
  test('an address with a stray % gets a client error', async ({ request }) => {
    for (const path of ['/%', '/contact/%']) {
      const status = (await request.get(path)).status();
      expect(status, path).toBeGreaterThanOrEqual(400);
      expect(status, path).toBeLessThan(500);
    }
  });
});

// Not `@smoke`: against the live site a report would really email the owner.
test.describe('not found page broken-link report', () => {
  test.use({ allowedConsoleErrors: [/status of (404|500)/] });

  // The endpoint limits each visitor, so every test is a visitor of its own.
  test.beforeEach(async ({ page }) => {
    await page.setExtraHTTPHeaders(newVisitor());
  });

  /**
   * Steps:
   * 1. Open a missing address with a query and a fragment, coming from another page.
   * 2. Press "Tell me about a broken link" and catch the request it sends.
   * 3. Check it posts the path and query (never the fragment) and the referrer, and that the
   *    page thanks the visitor, moves focus to the thanks and offers no second press.
   */
  test('one press reports the missing address and the page that linked to it', async ({ page }) => {
    await page.goto('/no-such-page?ref=talk#top', { referer: 'https://example.com/post' });
    const sent = page.waitForRequest('**/api/broken-link');
    await page.getByRole('button', { name: 'Tell me about a broken link' }).click();

    const request = await sent;
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toEqual({
      path: '/no-such-page?ref=talk',
      referrer: 'https://example.com/post',
    });
    expect((await request.response())?.status()).toBe(200);
    await expect(page.getByText('Thanks, the link is reported.', { exact: false })).toBeFocused();
    await expect(page.getByRole('button', { name: /broken link/ })).toHaveCount(0);
  });

  /**
   * Steps:
   * 1. Make the endpoint answer 500, then open a missing address and press the button.
   * 2. Check the page says the report did not send, links the contact form, and keeps the
   *    button for another try.
   */
  test('says when the report did not send and offers the contact form', async ({ page }) => {
    await page.route('**/api/broken-link', (route) =>
      route.fulfill({ status: 500, json: { status: 'failed' } }),
    );
    await page.goto('/no-such-page');
    await page.getByRole('button', { name: 'Tell me about a broken link' }).click();

    await expect(page.getByText('That didn’t send.', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'contact form' })).toHaveAttribute(
      'href',
      '/contact',
    );
    await expect(page.getByRole('button', { name: 'Tell me about a broken link' })).toBeEnabled();
  });
});
