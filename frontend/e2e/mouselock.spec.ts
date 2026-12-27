import type { Page } from '@playwright/test';

import { asks, countAsks } from './asks.ts';
import { expect, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

import { mouseButtons } from '../src/sim/touch.ts';
import { PART_LIST_IDLE_MS } from '../src/sim/tuning.ts';

// Only headless Firefox grants a pointer lock; its movement is wrong, so the crosshair's math has unit tests instead (#408).
test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'headless Chromium never grants a pointer lock');
  await countAsks(page);
  await page.addInitScript(() => {
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: true }));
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
  // The lock shows on the document before its pointerlockchange event places the crosshair.
  await expect.poll(async () => (await state(page)).crosshair).toBeDefined();
};

/** What the browser does on Esc: it lets the mouse go, whatever the page wants. */
const browserLetsGo = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    document.exitPointerLock();
  });
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  // And before its pointerlockchange event clears the crosshair.
  await expect.poll(async () => (await state(page)).crosshair).toBeUndefined();
};

/** Clicks the fullscreen switch in the top left, where the page's own height puts it. */
const clickSwitch = async (page: Page): Promise<void> => {
  await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
  const height = await page.evaluate(() => window.innerHeight);
  const b = mouseButtons({ height, dpr: 1, fullscreen: (await state(page)).fullscreen })[0];
  expect(b, 'the switch is laid out').toBeDefined();
  await page.mouse.click((b?.x ?? 0) + (b?.width ?? 0) / 2, (b?.y ?? 0) + (b?.height ?? 0) / 2);
};

test('a click keeps the mouse in and draws the crosshair; a screen lets it go', async ({ page }) => {
  await expect.poll(async () => (await state(page)).touchButtons, 'the fullscreen switch shows while the mouse is free').toEqual(['fullscreen']);
  await lockByClick(page);
  expect((await state(page)).fullscreen, 'a click in the game never goes fullscreen').toBe(false);
  await expect.poll(async () => (await state(page)).touchButtons, 'and hides while it is kept in').toEqual([]);

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  // The lock goes from the document before its pointerlockchange event clears the crosshair.
  await expect.poll(async () => (await state(page)).crosshair).toBeUndefined();
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  await lockByClick(page);
});

test('the crosshair stays at its place on the screen when the window resizes', async ({ page }) => {
  const before = page.viewportSize() ?? { width: 0, height: 0 };
  await lockByClick(page);
  const at = (await state(page)).crosshair ?? { x: 0, y: 0 };
  const after = { width: Math.round(before.width * 1.25), height: Math.round(before.height * 1.25) };
  await page.setViewportSize(after);
  await expect.poll(async () => (await state(page)).crosshair?.x ?? 0).toBeCloseTo((at.x * after.width) / before.width, 0);
  expect((await state(page)).crosshair?.y ?? 0).toBeCloseTo((at.y * after.height) / before.height, 0);
});

test('after the switch, a click keeps the mouse in and the page stays fullscreen; one Esc ends both and opens nothing', async ({ page }) => {
  await clickSwitch(page);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  await lockByClick(page);
  expect((await state(page)).fullscreen, 'keeping the mouse in stays fullscreen').toBe(true);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen, 'Esc opens no screen').toBe(false);
  await expect.poll(async () => (await state(page)).touchButtons, 'the switch shows, to go back').toEqual(['fullscreen']);

  await lockByClick(page);
  expect((await asks(page)).fullscreen, 'the click back in asks for nothing; only the switch asked').toBe(1);
});

test('F2 lets the mouse go for the settings, and the page stays fullscreen', async ({ page }) => {
  await clickSwitch(page);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  await lockByClick(page);

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  expect((await state(page)).fullscreen).toBe(true);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  expect((await state(page)).fullscreen).toBe(true);
});

test('a click on the fullscreen switch goes fullscreen without keeping the mouse in', async ({ page }) => {
  await clickSwitch(page);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  expect((await asks(page)).lock, 'the switch never asks for the lock').toBe(0);
  await lockByClick(page);
  expect((await asks(page)).lock, 'a click in the game does').toBe(1);
});

test('the browser letting the mouse go opens nothing, with or without the Esc that came with it', async ({ page }) => {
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
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen).toBe(false);
  expect((await state(page)).crosshair).toBeUndefined();

  await lockByClick(page);
  await browserLetsGo(page);
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen).toBe(false);
});

test('the part list keeps the mouse in, and letting go closes it', async ({ page }) => {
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

test('the browser letting the mouse go stops firing, even with the button still held (#445)', async ({ page }) => {
  const box = await page.locator('#game canvas').boundingBox();
  if (box === null) {
    throw new Error('canvas has no bounding box');
  }
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(true);
  const shots = (await state(page)).shotsFired;
  await expect.poll(async () => (await state(page)).shotsFired, { message: 'the ship fires' }).toBeGreaterThan(shots);

  await browserLetsGo(page);
  await ticksPass(page, 2);
  const letGo = (await state(page)).shotsFired;
  // A second of game time: longer than any weapon waits between shots.
  await ticksPass(page, 60);
  expect((await state(page)).shotsFired, 'letting the mouse go stops firing').toBe(letGo);
  await page.mouse.up();
});
