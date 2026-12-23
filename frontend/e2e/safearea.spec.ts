import type { Page } from '@playwright/test';

import { expect, fresh, registerPlayer, signIn, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { coveredOnScreen } from './screens.ts';

/** An iPhone 17 held sideways: the page size when the game is added to the home screen, and the safe area Safari reports in a tab (#516). */
const IPHONE = { width: 874, height: 402 };
const INSETS = { top: 0, right: 62, bottom: 20, left: 62 };

test.use({ viewport: IPHONE });

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can set a safe area, through its DevTools protocol');
});

/** Gives page the iPhone's safe area, and checks the page reads it, so no spec passes without one. */
async function withInsets(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
  await page.goto('/');
  const read = await page.locator('#safe-area').evaluate((el) => {
    const s = getComputedStyle(el);

    return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft];
  });
  expect(read, 'the page sees the safe area').toEqual([INSETS.top, INSETS.right, INSETS.bottom, INSETS.left].map((n) => `${String(n)}px`));
}

/** The enemies' sheets, held back so the loading strip stays up under the first intro. */
const ENEMY_SHEETS = /\/static\/assets\/(klaed|nairan|nautolan)\//;

/** Where the open screen or the loading strip reaches into the safe area's insets, or a screen runs off or under something. */
async function outsideSafeArea(page: Page): Promise<string[]> {
  const out = await page.evaluate((insets) => {
    const found: string[] = [];
    for (const screen of document.querySelectorAll<HTMLElement>('.name-screen:not([hidden]):not([inert]), .loading-strip:not([hidden])')) {
      const box = screen.getBoundingClientRect();
      if (box.left < insets.left || box.top < insets.top || box.right > window.innerWidth - insets.right || box.bottom > window.innerHeight - insets.bottom) {
        found.push(`${screen.id} at ${String(box.left)},${String(box.top)} to ${String(box.right)},${String(box.bottom)}`);
      }
    }

    return found;
  }, INSETS);

  return [...out, ...(await coveredOnScreen(page))];
}

fresh('the name screen, the first intro and the loading strip keep clear of the camera island and the home bar (#516)', async ({ page }) => {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ENEMY_SHEETS, async (route) => {
    await gate;
    await route.continue();
  });
  await withInsets(page);
  await expect(page.locator('#name-form')).toBeVisible();
  expect(await outsideSafeArea(page)).toEqual([]);

  await page.getByLabel('Pick a name').fill('Island');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const intro = page.locator('#intro-form');
  const strip = page.locator('#loading-strip');
  await expect(intro).toBeVisible();
  await expect(strip).toBeVisible();
  expect(await outsideSafeArea(page)).toEqual([]);
  const introBox = await intro.boundingBox();
  const stripBox = await strip.boundingBox();
  expect((introBox?.y ?? 0) + (introBox?.height ?? 0), 'the intro sits above the strip').toBeLessThanOrEqual(stripBox?.y ?? 0);

  release();
  await expect(strip).toBeHidden();
  expect(await outsideSafeArea(page)).toEqual([]);
});

test('help, settings, the victory screen and the squadron screen keep clear of the camera island (#516)', async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  await withInsets(page);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  for (const [key, open] of [
    ['F1', 'introScreen'],
    ['F2', 'settingsScreen'],
    // The development key Y opens the victory screen (#156).
    ['y', 'victoryScreen'],
  ] as const) {
    await page.keyboard.press(key);
    await expect.poll(async () => (await state(page))[open]).toBe(true);
    expect(await outsideSafeArea(page), open).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page))[open]).toBe(false);
  }

  // A second player meets the join screen: the first page's squadron has room.
  const context = await browser.newContext({ baseURL: baseURL ?? '', viewport: IPHONE });
  await signIn(context, await registerPlayer(context.request, 'Joiner'));
  const joiner = await context.newPage();
  await withInsets(joiner);
  await joiner.waitForFunction(() => window.voidmarch?.squadronScreen === true);
  await expect(joiner.locator('#squadron-list .squadron').first()).toBeVisible();
  expect(await outsideSafeArea(joiner)).toEqual([]);
  await context.close();
});
