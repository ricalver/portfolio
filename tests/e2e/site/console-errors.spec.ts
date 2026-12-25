/**
 * Checks the suite's `failOnConsoleErrors` fixture itself, so a broken guard cannot pass
 * silently.
 *
 * Variations: runs in all five functional projects.
 *
 * @packageDocumentation
 */

import { test } from '@portfolio/e2e/fixtures';

test.describe('console error guard', () => {
  /**
   * Steps:
   * 1. Open the home page and log an error to the browser console.
   * 2. The fixture fails the test when it ends; `test.fail()` turns that expected failure
   *    into a pass, and would report a failure if the guard let the error through.
   */
  test('a console error fails the test', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => console.error('deliberate error from the guard test'));
  });

  /**
   * Steps:
   * 1. Open the home page and throw an error that nothing catches.
   * 2. As above, the guard must fail the test.
   */
  test('an uncaught page error fails the test', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('deliberate uncaught error from the guard test');
      });
    });
    await page.waitForFunction(() => true);
  });

  /**
   * Steps:
   * 1. Answer a script address on another site with an empty script, so nothing else fails.
   * 2. Open the home page and add that script, which the Content-Security-Policy does not allow.
   * 3. As above, the guard must fail the test.
   */
  test('a Content-Security-Policy violation fails the test', async ({ page }) => {
    test.fail();
    await page.route('https://blocked.test/script.js', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: '' }),
    );
    await page.goto('/');
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const script = document.createElement('script');
          script.src = 'https://blocked.test/script.js';
          script.onload = resolve;
          document.body.append(script);
        }),
    );
  });
});
