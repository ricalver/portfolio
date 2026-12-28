/**
 * The phone on small screens: it fills a phone screen's width, and its dialogs stay inside a
 * short one, with every setting in reach. The window also keeps to itself: a drag on it leaves
 * the page behind it still, its suggestions stay under their field, and an opened call pushes the
 * older ones down while it fills the free height.
 *
 * Needs a site with the phone on, as in the voice stack (`pnpm call:up`), and runs with
 * `pnpm e2e:call`. It places no call: the recent calls are put in the browser's storage.
 *
 * Variations: Chromium and Firefox.
 *
 * @packageDocumentation
 */

import type { Page } from '@playwright/test';
import { expect, test } from '@portfolio/e2e/fixtures';
import { PhoneWidget } from '@portfolio/e2e/fixtures/phone-widget';

/** An INVITE with enough headers and SDP to fill the call's details. */
const invite = [
  'INVITE sip:ivr@localhost SIP/2.0',
  ...Array.from({ length: 14 }, (_, index) => `X-Header-${index}: value ${index}`),
  'Call-ID: layout@test',
  'CSeq: 1 INVITE',
  'Content-Type: application/sdp',
  '',
  'v=0',
  ...Array.from({ length: 20 }, (_, index) => `a=line:${index}`),
].join('\r\n');

/** Puts `count` finished calls in the phone's history before the page loads. */
async function seedCalls(page: Page, count: number, target = 'sip:ivr@localhost') {
  await page.addInitScript(
    ({ many, text, address }) => {
      const now = Date.now();
      const calls = Array.from({ length: many }, (_, index) => ({
        id: `seeded-${index}`,
        target: address,
        startedAt: now - 8_000 - index * 1_000,
        endedAt: now - 1_000 - index * 1_000,
        result: { kind: 'answered', seconds: 7 },
        log: [{ direction: 'sent', text, at: 0 }],
      }));
      window.sessionStorage.setItem('sip-phone:history', JSON.stringify(calls));
    },
    { many: count, text: invite, address: target },
  );
}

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

  // Too short a window for an opened call, set by the visitor or by the screen.
  for (const [name, size, height] of [
    ['with a low divider', { width: 560, height: 520 }, 900],
    ['in a small window', { width: 360, height: 420 }, 900],
    ['on a short screen', undefined, 600],
  ] as const) {
    test(`shows all of an opened call, over the older ones, ${name}`, async ({ page }) => {
      await seedCalls(page, 5);
      await page.addInitScript((kept) => {
        if (kept !== undefined) {
          window.localStorage.setItem('sip-phone:size', JSON.stringify(kept));
        }
      }, size);
      await page.setViewportSize({ width: 1024, height });
      await page.goto('/');
      await new PhoneWidget(page).open.click();

      const recent = page.getByRole('region', { name: 'Recent calls' });
      const calls = recent.getByRole('list').first().locator(':scope > li');
      await calls.first().getByRole('button', { expanded: false }).first().click();
      await calls
        .first()
        .getByRole('button', { name: /INVITE/ })
        .click();
      for (const tab of ['Headers', 'SDP', 'Raw']) {
        await calls.first().getByRole('tab', { name: tab }).click();
        const details = calls.first().getByRole('region', { name: /INVITE/ });
        // The details end inside their call, and the next call starts after it.
        await expect
          .poll(async () => {
            const [inner, card, next] = await Promise.all([
              details.boundingBox(),
              calls.first().boundingBox(),
              calls.nth(1).boundingBox(),
            ]);
            if (inner === null || card === null || next === null) return undefined;
            const cardEnd = card.y + card.height;
            return inner.y + inner.height <= cardEnd && cardEnd <= next.y;
          })
          .toBe(true);
      }
      // The older calls moved down, still in reach of the list's scroll bar.
      await calls.last().scrollIntoViewIfNeeded();
      await expect(calls.last()).toBeInViewport({ ratio: 0.9 });
    });
  }

  /**
   * The opened call takes the list's height but for half the next listing, whatever happened to
   * the list since, and still never covers an older call.
   *
   * Steps:
   * 1. Open the second of three calls in a window tall enough to hold a failed call's banner too.
   * 2. Close and reopen the list, shrink and grow the screen, minimize and reopen the phone, and
   *    let a new call end; check the opened call after each.
   */
  test.describe('an opened call', () => {
    // The browser's line for the address nobody answers at.
    test.use({ allowedConsoleErrors: [/WebSocket|can’t establish a connection/] });

    test('keeps filling the free height, without covering older calls', async ({ page }) => {
      await seedCalls(page, 3, 'sip:nobody@127.0.0.1:9');
      await page.addInitScript(() => {
        window.localStorage.setItem('sip-phone:size', JSON.stringify({ width: 600, height: 1340 }));
      });
      await page.setViewportSize({ width: 1280, height: 1400 });
      await page.goto('/');
      const phone = new PhoneWidget(page);
      await phone.open.click();

      const recent = page.getByRole('region', { name: 'Recent calls' });
      const list = recent.getByRole('list').first();
      const calls = list.locator(':scope > li');
      const card = calls.filter({ has: page.getByRole('tab', { name: 'Flow', selected: true }) });
      const older = calls.last();
      await calls.nth(1).getByRole('button', { expanded: false }).first().click();

      const fills = async (after: string) => {
        await expect
          .poll(
            async () => {
              const [room, opened, next] = await Promise.all([
                list.boundingBox(),
                card.boundingBox(),
                older.boundingBox(),
              ]);
              if (room === null || opened === null || next === null) return undefined;
              // Half a listing (20 px), and the gap and padding, stay free under it.
              const free = room.height - opened.height;
              return { fills: free >= 20 && free <= 30, clear: opened.y + opened.height <= next.y };
            },
            { message: `the opened call after ${after}` },
          )
          .toEqual({ fills: true, clear: true });
      };
      await fills('opening');

      const heading = recent.getByRole('button', { name: 'Recent calls' });
      await heading.click();
      await expect(list).toBeHidden();
      await heading.click();
      await fills('closing and reopening the list');

      const before = (await card.boundingBox())?.height ?? 0;
      await page.setViewportSize({ width: 1280, height: 1250 });
      await expect.poll(async () => (await card.boundingBox())?.height).toBeLessThan(before);
      await fills('shrinking the screen');
      await page.setViewportSize({ width: 1280, height: 1400 });
      await expect.poll(async () => (await card.boundingBox())?.height).toBe(before);
      await fills('growing the screen');

      await page.getByRole('button', { name: 'Minimize the phone' }).click();
      await phone.open.click();
      await fills('reopening the phone');

      await recent
        .getByRole('button', { name: /^Call .* again$/ })
        .first()
        .click();
      await expect(calls).toHaveCount(4);
      await fills('a call ends');
    });
  });

  test('keeps the suggestions under the address while the page scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    await new PhoneWidget(page).open.click();
    await page.getByRole('combobox', { name: 'Address' }).click();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    // Finish opening first: the list grows into place.
    await list.evaluate((element) =>
      Promise.all(
        (element.parentElement ?? element)
          .getAnimations({ subtree: true })
          .map(({ finished }) => finished),
      ),
    );
    // Read right after each scroll, before anything can move the list back to its place.
    const tops = await list.evaluate((element) =>
      [0, 60, 200, 340].map((top) => {
        window.scrollTo({ top, behavior: 'instant' });
        return Math.round(element.getBoundingClientRect().top);
      }),
    );
    expect(new Set(tops).size).toBe(1);
  });
});

test.describe('the phone on a touch screen @sip', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Touch drags need Chromium.');
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  /** Drags one finger up the screen from a point, as a visitor scrolling would. */
  async function dragUp(page: Page, x: number, y: number) {
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let moved = 10; moved <= 150; moved += 10) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - moved }],
      });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  }
  const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

  test('a drag on the window leaves the page behind it still', async ({ page }) => {
    await seedCalls(page, 5);
    await page.goto('/');
    await new PhoneWidget(page).open.click();
    const recent = page.getByRole('region', { name: 'Recent calls' });
    // Opened all the way: it grows out of its corner to the screen's width.
    const panel = page.getByRole('region', { name: 'IVR demo' });
    await expect.poll(async () => (await panel.boundingBox())?.width).toBe(390);
    const title = await page.getByRole('heading', { name: 'IVR demo' }).boundingBox();
    const list = recent.getByRole('list').first();
    const box = await list.boundingBox();
    if (title === null || box === null) throw new Error('the phone has no size');

    await dragUp(page, title.x + 40, title.y + title.height / 2);
    expect(await scrolled(page)).toBe(0);
    // The recent calls still scroll, and at their end the page stays put too.
    await dragUp(page, box.x + 100, box.y + box.height / 2);
    await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await dragUp(page, box.x + 100, box.y + box.height / 2);
    expect(await scrolled(page)).toBe(0);
    // The page itself scrolls as before, above the phone.
    await dragUp(page, 195, 260);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  });
});
