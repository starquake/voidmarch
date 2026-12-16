import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

import { mouseButtons } from '../src/sim/touch.ts';
import { LOCK_ESC_GRACE_MS, PART_LIST_IDLE_MS } from '../src/sim/tuning.ts';

// Only headless Firefox grants a pointer lock; its movement is wrong, so the crosshair's math has unit tests instead (#408).
test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'headless Chromium never grants a pointer lock');
  await page.addInitScript(() => {
    // Windowed: a scripted Esc would leave fullscreen instead (fullscreen.spec.ts has fullscreen).
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: true, fullscreen: false }));
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
});

const lockByClick = async (page: Page): Promise<void> => {
  const box = await page.locator('#game canvas').boundingBox();
  if (box === null) {
    throw new Error('canvas has no bounding box');
  }
  await page.mouse.click(box.x + box.width / 2 + 100, box.y + box.height / 2);
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(true);
};

/** What the browser does on Esc: it lets the mouse go, whatever the page wants. */
const browserLetsGo = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    document.exitPointerLock();
  });
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
};

test('a click keeps the mouse in and draws the crosshair; a screen lets it go', async ({ page }) => {
  await expect.poll(async () => (await state(page)).touchButtons, 'the fullscreen switch shows while the mouse is free').toEqual(['fullscreen']);
  await lockByClick(page);
  expect((await state(page)).crosshair).toBeDefined();
  await expect.poll(async () => (await state(page)).touchButtons, 'and hides while it is kept in').toEqual([]);

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  expect((await state(page)).crosshair).toBeUndefined();
  expect((await state(page)).settingsScreen, 'a screen taking the mouse is not Esc').toBe(false);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);

  await lockByClick(page);
  // An Esc the moment the map takes the mouse is the player's own, so it closes the map.
  await page.evaluate(() => {
    document.addEventListener(
      'pointerlockchange',
      () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
      },
      { once: true },
    );
  });
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  expect((await state(page)).settingsScreen).toBe(false);
  await lockByClick(page);
});

test('with fullscreen on, one click keeps the mouse in and goes fullscreen, and one Esc ends both and opens the settings', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: true, fullscreen: true }));
  });
  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  const before = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));

  await lockByClick(page);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  expect((await state(page)).pointerLocked, 'going fullscreen keeps the mouse in').toBe(true);
  // The page grows; the crosshair stays where the click was on the screen.
  const after = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  await expect.poll(async () => (await state(page)).crosshair?.x ?? 0).toBeCloseTo(((before.width / 2 + 100) * after.width) / before.width, 0);
  expect((await state(page)).crosshair?.y ?? 0).toBeCloseTo((before.height / 2) * (after.height / before.height), 0);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
});

test('a click on the fullscreen switch goes fullscreen without keeping the mouse in', async ({ page }) => {
  await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
  const height = await page.evaluate(() => window.innerHeight);
  const b = mouseButtons({ height, dpr: 1, fullscreen: false })[0];
  expect(b, 'the switch is laid out').toBeDefined();
  await page.mouse.click((b?.x ?? 0) + (b?.width ?? 0) / 2, (b?.y ?? 0) + (b?.height ?? 0) / 2);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  // A lock is granted a moment after it is asked for.
  await page.waitForTimeout(300);
  expect((await state(page)).pointerLocked).toBe(false);
});

test('the browser letting the mouse go opens the settings, as Esc does, and the Esc that came with it does not close them', async ({ page }) => {
  await lockByClick(page);
  // Some browsers also hand the page the Esc that let the mouse go; send it just after, as they would.
  await page.evaluate(() => {
    document.addEventListener(
      'pointerlockchange',
      () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
      },
      { once: true },
    );
  });
  await browserLetsGo(page);
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen, 'the Esc that came with it is ignored').toBe(true);

  // A fixed wait: the grace is measured in real time, not in sim ticks.
  await page.waitForTimeout(LOCK_ESC_GRACE_MS + 100);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
});

test('the part list keeps the mouse in, and letting go closes it instead of opening the settings', async ({ page }) => {
  await lockByClick(page);
  const opened = Date.now();
  await page.keyboard.press('1');
  const drop = page.locator('#hud-gauge .hud-drop');
  await expect(drop).toBeVisible();
  expect((await state(page)).pointerLocked).toBe(true);

  await browserLetsGo(page);
  await expect(drop).toBeHidden();
  expect(Date.now() - opened, 'closed by letting go, sooner than the list closes by itself').toBeLessThan(PART_LIST_IDLE_MS);
  expect((await state(page)).settingsScreen).toBe(false);
});
