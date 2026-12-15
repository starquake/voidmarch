import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

import { LOCK_ESC_GRACE_MS } from '../src/sim/tuning.ts';

// Only headless Firefox grants a pointer lock; its movement is wrong, so the crosshair's math has unit tests instead (#408).
test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'headless Chromium never grants a pointer lock');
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
};

/** What the browser does on Esc: it lets the mouse go, whatever the page wants. */
const browserLetsGo = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    document.exitPointerLock();
  });
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
};

test('a click keeps the mouse in and draws the crosshair; a screen lets it go', async ({ page }) => {
  await lockByClick(page);
  expect((await state(page)).crosshair).toBeDefined();

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect.poll(async () => (await state(page)).pointerLocked).toBe(false);
  expect((await state(page)).crosshair).toBeUndefined();
  expect((await state(page)).settingsScreen, 'a screen taking the mouse is not Esc').toBe(false);

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  await lockByClick(page);
});

test('the browser letting the mouse go opens the settings, as Esc does', async ({ page }) => {
  await lockByClick(page);
  await browserLetsGo(page);
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);

  await page.waitForTimeout(LOCK_ESC_GRACE_MS + 100);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
});

test('the part list keeps the mouse in, and letting go closes it instead of opening the settings', async ({ page }) => {
  await lockByClick(page);
  await page.keyboard.press('1');
  const drop = page.locator('#hud-gauge .hud-drop');
  await expect(drop).toBeVisible();
  expect((await state(page)).pointerLocked).toBe(true);

  await browserLetsGo(page);
  await expect(drop).toBeHidden();
  expect((await state(page)).settingsScreen).toBe(false);
});
