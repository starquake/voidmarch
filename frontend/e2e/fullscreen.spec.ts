import type { Page } from '@playwright/test';

import { mouseButtons } from '../src/sim/touch.ts';
import { asks, countAsks } from './asks.ts';
import { expect, fresh, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

// Both headless browsers grant fullscreen on a click; Firefox's page then grows to its screen.

const savedDisplay = async (page: Page): Promise<unknown> => page.evaluate(() => JSON.parse(localStorage.getItem('voidmarch.display') ?? 'null') as unknown);

/** The center of the fullscreen switch in the corner. */
const corner = async (page: Page): Promise<{ x: number; y: number }> => {
  // The page's own height: Firefox's grows in fullscreen.
  const height = await page.evaluate(() => window.innerHeight);
  const fullscreen = (await state(page)).fullscreen;
  const b = mouseButtons({ height, dpr: 1, fullscreen })[0];
  expect(b, 'the switch is laid out').toBeDefined();

  return { x: (b?.x ?? 0) + (b?.width ?? 0) / 2, y: (b?.y ?? 0) + (b?.height ?? 0) / 2 };
};

fresh('a first visit has one Play, and playing stays in a window', async ({ page }) => {
  await countAsks(page);
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Screen');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(page.locator('#intro-play')).toBeEnabled();
  await expect(page.locator('.intro-friends-buttons button:visible')).toHaveText(['Copy link', 'Play']);

  await page.locator('#intro-play').click();
  await expect(page.locator('#intro-form')).toBeHidden();
  expect((await asks(page)).fullscreen, 'Play never asks for fullscreen').toBe(0);
});

test('a click in the game never goes fullscreen, and leaving fullscreen opens nothing', async ({ page }) => {
  await countAsks(page);
  // A fullscreen setting an older test preview saved is ignored. Saved before the game boots, so it boots once.
  await page.addInitScript(() => {
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: false, fullscreen: true }));
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(size.width / 2, size.height / 2);
  expect((await asks(page)).fullscreen, 'a click in the game never asks for fullscreen').toBe(0);

  const on = await corner(page);
  await page.mouse.click(on.x, on.y);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
  // Leaving another way, as the system does.
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen).toBe(false);
  await page.mouse.click(size.width / 2, size.height / 2);
  expect((await asks(page)).fullscreen, 'the click back in asks for nothing; only the switch asked').toBe(1);
});

test.describe('in the game', () => {
  test.beforeEach(async ({ page }) => {
    await countAsks(page);
    await page.goto('/');
    // The map needs the server's state: M does nothing until the game is online.
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  });

  test('with the mouse free, the corner switch goes fullscreen and back without firing or saving', async ({ page }) => {
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    const saved = await savedDisplay(page);
    const shots = (await state(page)).shotsFired;

    const cursor = async (): Promise<string> => page.locator('#game canvas').evaluate((canvas) => getComputedStyle(canvas).cursor);
    expect(await cursor()).toBe('crosshair');
    // Held 24 ticks, 0.4 s of game time: long enough that a press on the game would fire.
    const on = await corner(page);
    await page.mouse.move(on.x, on.y);
    await expect.poll(cursor, 'a hand over the switch').toBe('pointer');
    await page.mouse.down();
    await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
    await ticksPass(page, 24);
    expect((await state(page)).shotsFired, 'holding the switch fires nothing').toBe(shots);
    await page.mouse.up();

    const off = await corner(page);
    await page.mouse.click(off.x, off.y);
    await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
    await page.mouse.move(off.x + 200, off.y + 200);
    await expect.poll(cursor, 'the crosshair again beside it').toBe('crosshair');
    expect(await savedDisplay(page), 'fullscreen is not a setting').toEqual(saved);
  });

  test('the corner switch hides over the settings and the map, and the settings have no Screen row', async ({ page }) => {
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    await page.keyboard.press('F2');
    await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
    await expect.poll(async () => (await state(page)).touchButtons).toEqual([]);
    await expect(page.locator('#settings-rows .settings-row', { hasText: 'Screen' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    // The map opens only online; a slow machine can still be connecting here.
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    await page.keyboard.press('m');
    await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
    await expect.poll(async () => (await state(page)).touchButtons).toEqual([]);
  });
});
