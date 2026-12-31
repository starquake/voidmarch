import type { CDPSession, Page } from '@playwright/test';

import { touchButtons } from '../src/sim/touch.ts';
import { MISSION_ARROW_MARGIN_PX, MISSION_ARROW_SIZE_PX } from '../src/sim/tuning.ts';
import { expect, fresh, registerPlayer, signIn, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { coveredOnScreen } from './screens.ts';

/** An iPhone 17 held sideways: the page size when the game is added to the home screen, and the safe area Safari reports in a tab (#516). */
const IPHONE = { width: 874, height: 402 };
const INSETS = { top: 0, right: 62, bottom: 20, left: 62 };
/** A safe area on every side, so an arrow that keeps its margin from the screen's edge instead fails, whichever way the mission lies (#549). */
const ALL_SIDES = { top: 30, right: 62, bottom: 30, left: 62 };

type Sides = typeof INSETS;

test.use({ viewport: IPHONE });

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can set a safe area, through its DevTools protocol');
});

/**
 * Gives page the iPhone's safe area, or insets, and loads path; it checks the
 * page reads them, so no spec passes without one. The session it returns can
 * change the safe area again.
 */
async function withInsets(page: Page, insets: Sides = INSETS, path = '/'): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.goto(path);
  const read = await page.locator('#safe-area').evaluate((el) => {
    const s = getComputedStyle(el);

    return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft];
  });
  expect(read, 'the page sees the safe area').toEqual([insets.top, insets.right, insets.bottom, insets.left].map((n) => `${String(n)}px`));

  return cdp;
}

/** Whether a box in CSS pixels is inside the safe area of a page width by height, at least clear pixels in from its edges. */
function inside(box: { x: number; y: number; width: number; height: number }, insets: Sides, width: number, height: number, clear = 0): boolean {
  return (
    box.x >= insets.left + clear &&
    box.y >= insets.top + clear &&
    box.x + box.width <= width - insets.right - clear &&
    box.y + box.height <= height - insets.bottom - clear
  );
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
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
  expect(await outsideSafeArea(page)).toEqual([]);
});

test('help, settings, the victory screen and the squadron screen keep clear of the camera island (#516)', async ({ page, ownBrowser, baseURL }) => {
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
  const context = await (await ownBrowser()).newContext({ baseURL: baseURL ?? '', viewport: IPHONE });
  await signIn(context, await registerPlayer(context.request, 'Joiner'));
  const joiner = await context.newPage();
  await withInsets(joiner);
  await joiner.waitForFunction(() => window.voidmarch?.squadronScreen === true);
  await expect(joiner.locator('#squadron-list .squadron').first()).toBeVisible();
  expect(await outsideSafeArea(joiner)).toEqual([]);
  await context.close();
});

test('the mission arrow and the weapon gauge keep clear of the camera island and the round corners (#549)', async ({ page }) => {
  await withInsets(page, ALL_SIDES);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect.poll(async () => (await state(page)).missionArrowTip, { message: 'the mission arrow shows' }).toBeDefined();
  const tip = (await state(page)).missionArrowTip ?? { x: 0, y: 0 };
  // The arrow sits its margin in from the safe area's edge, so its tip is at least the margin less its length in.
  const clear = MISSION_ARROW_MARGIN_PX - MISSION_ARROW_SIZE_PX;
  expect(inside({ ...tip, width: 0, height: 0 }, ALL_SIDES, IPHONE.width, IPHONE.height, clear), `the arrow's tip at ${String(tip.x)},${String(tip.y)}`).toBe(true);

  // The gauge keeps above the home bar. On the left it stays 12 px in, below the island, so it doesn't reach an arrow straight down.
  const gauge = await page.locator('#hud-gauge').boundingBox();
  if (gauge === null) {
    throw new Error('no gauge');
  }
  expect(gauge.y + gauge.height, 'the gauge above the home bar').toBeLessThanOrEqual(IPHONE.height - ALL_SIDES.bottom);
  expect(gauge.x, 'the gauge 12 px from the left').toBe(12);
});

/** How far a new part's callout arrow stays above its slot's gold ring, at least, in CSS pixels (#410). */
const CALLOUT_CLEAR_PX = 8;

test('a new part\'s callout moves up with the gauge, so its arrow stays clear of the slot\'s ring (#410)', async ({ page }) => {
  const cdp = await withInsets(page, ALL_SIDES);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(page.locator('#hud-gauge')).toBeVisible();
  const clear = await page.evaluate(() => {
    const found: Record<string, number> = {};
    for (const callout of document.querySelectorAll<HTMLElement>('#hud-hints .hud-callout')) {
      const kind = callout.dataset.callout ?? '';
      const slot = document.querySelector(`#hud-gauge [data-slot="${kind}"]`)?.getBoundingClientRect();
      // Shown only to measure: the hints are off in the specs, and a callout needs a second part.
      callout.hidden = false;
      const box = callout.getBoundingClientRect();
      const arrow = getComputedStyle(callout, '::after');
      // The arrow is a square turned 45 degrees: its tip is half a diagonal below its middle.
      const side = parseFloat(arrow.height) + parseFloat(arrow.borderBottomWidth);
      const middle = box.bottom - parseFloat(getComputedStyle(callout).borderBottomWidth) - parseFloat(arrow.bottom) - side / 2;
      const tip = middle + side * Math.SQRT1_2;
      callout.hidden = true;
      // The ring is a 2 px box shadow around the slot.
      found[kind] = slot === undefined ? Number.NaN : Math.round(slot.top - 2 - tip);
    }

    return found;
  });
  expect(Object.keys(clear).sort()).toEqual(['engine', 'shield', 'weapon']);
  for (const [kind, px] of Object.entries(clear)) {
    expect(px, `the ${kind} callout's arrow above its ring, with a home bar`).toBeGreaterThanOrEqual(CALLOUT_CLEAR_PX);
  }

  // The safe area changes in place, as when a phone turns, so the game boots once.
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 0, bottom: 0, left: 0 } });
  await expect(page.locator('#hud-hints .hud-callout').first(), 'with no home bar, where it always was').toHaveCSS('bottom', '84px');
});

test('on touch, the squadron screen keeps clear of the top left buttons (#549)', async ({ page, ownBrowser, baseURL }) => {
  test.setTimeout(60_000);
  await withInsets(page, INSETS, '/?touch=1');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  // A second player meets the join screen: the first page's squadron has room.
  const context = await (await ownBrowser()).newContext({ baseURL: baseURL ?? '', viewport: IPHONE, hasTouch: true });
  await signIn(context, await registerPlayer(context.request, 'Thumb'));
  const joiner = await context.newPage();
  await withInsets(joiner, INSETS, '/?touch=1');
  await joiner.waitForFunction(() => window.voidmarch?.squadronScreen === true);
  await expect(joiner.locator('#squadron-list .squadron').first()).toBeVisible();
  const shown = (await state(joiner)).touchButtons;
  expect(shown, 'the top left buttons show beside the screen').toContain('help');

  const screen = await joiner.locator('#squadron-form').boundingBox();
  if (screen === null) {
    throw new Error('no squadron screen');
  }
  const buttons = touchButtons({ ...IPHONE, dpr: 1, down: false, canRespawn: false, beside: undefined, charges: 0, squadron: false, fullscreen: false, insetLeft: INSETS.left });
  for (const b of buttons.filter((r) => shown.includes(r.button))) {
    const apart = screen.x + screen.width <= b.x || b.x + b.width <= screen.x || screen.y + screen.height <= b.y || b.y + b.height <= screen.y;
    expect(apart, `the squadron screen over ${b.button}`).toBe(true);
  }
  expect(await outsideSafeArea(joiner)).toEqual([]);
  await context.close();
});
