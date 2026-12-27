/**
 * The phone on small screens: it fills a phone screen's width, and its dialogs stay inside a
 * short one, with every setting in reach.
 *
 * Needs a site with the phone on, as in the voice stack (`pnpm call:up`), and runs with
 * `pnpm e2e:call`. It places no call.
 *
 * Variations: Chromium and Firefox.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures';
import { PhoneWidget } from '@portfolio/e2e/fixtures/phone-widget';

test.describe('the phone on small screens @sip', () => {
  test('fills the width of a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await new PhoneWidget(page).open.click();

    const panel = page.getByRole('region', { name: 'IVR demo' });
    await expect
      .poll(async () => {
        const box = await panel.boundingBox();
        return box && [Math.round(box.x), Math.round(box.width)];
      })
      .toEqual([0, 390]);
  });

  test('keeps every audio setting in reach on a short screen', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 420 });
    await page.goto('/');
    await new PhoneWidget(page).open.click();
    await page.getByRole('button', { name: 'Phone menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByRole('button', { name: 'Audio', exact: true }).click();

    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    const last = dialog.getByRole('region', { name: 'Audio' }).getByRole('combobox').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
});
