import type { Page } from '@playwright/test';

import { mouseButtons } from '../src/sim/touch.ts';
import { expect, fresh, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

// Both headless browsers grant fullscreen on a click; Firefox's page then grows to its screen.

const online = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
};

const savedFullscreen = async (page: Page): Promise<unknown> =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('voidmarch.display') ?? '{}') as { fullscreen?: unknown }).fullscreen);

/** Signs up as a first visit and waits on the intro, with the game up behind it. */
async function firstVisit(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Screen');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await online(page);
  await expect(page.locator('#intro-play')).toBeEnabled();
}

fresh('a first visit asks fullscreen or a window once, and a window stays a window', async ({ page }) => {
  // A common laptop window; the intro with one Play fits it on most systems.
  await page.setViewportSize({ width: 1280, height: 720 });
  await firstVisit(page);
  await expect(page.locator('.intro-friends-buttons button:visible')).toHaveText(['Copy link', 'Play in a window', 'Play fullscreen']);
  const height = (): Promise<number> => page.locator('#intro-form').evaluate((form) => form.scrollHeight);
  const asking = await height();

  // Saved as fullscreen behind the game's back, so only the pick can save a window.
  await page.evaluate(() => {
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: false, fullscreen: true }));
  });
  await page.getByRole('button', { name: 'Play in a window' }).click();
  await expect(page.locator('#intro-form')).toBeHidden();
  expect(await savedFullscreen(page)).toBe(false);
  expect((await state(page)).fullscreen).toBe(false);

  await page.keyboard.press('F1');
  await expect.poll(async () => (await state(page)).introScreen).toBe(true);
  await expect(page.locator('.intro-friends-buttons button:visible'), 'F1 asks nothing').toHaveText(['Copy link', 'Play']);
  expect(asking, 'asking makes the intro no taller than one Play does').toBeLessThanOrEqual(await height());
});

fresh('Play fullscreen on a first visit goes fullscreen and remembers it', async ({ page }) => {
  await firstVisit(page);
  await page.getByRole('button', { name: 'Play fullscreen' }).click();
  await expect(page.locator('#intro-form')).toBeHidden();
  expect(await savedFullscreen(page)).toBe(true);
  await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
});

test.describe('in the game', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  });

  test('the Screen row switches at once and is remembered', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
    const row = page.locator('#settings-rows .settings-row', { hasText: 'Screen' });
    await expect(row).toHaveText('Screenwindowed');

    await row.click();
    await expect(row).toHaveText('Screenfullscreen');
    await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
    expect(await savedFullscreen(page)).toBe(true);

    await row.click();
    await expect(row).toHaveText('Screenwindowed');
    await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
    expect(await savedFullscreen(page)).toBe(false);
  });

  test('with the mouse free, the corner switch goes fullscreen and back without firing', async ({ page }) => {
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    const corner = async (): Promise<{ x: number; y: number }> => {
      // The page's own height: Firefox's grows in fullscreen.
      const height = await page.evaluate(() => window.innerHeight);
      const fullscreen = (await state(page)).fullscreen;
      const b = mouseButtons({ height, dpr: 1, fullscreen })[0];
      expect(b, 'the switch is laid out').toBeDefined();

      return { x: (b?.x ?? 0) + (b?.width ?? 0) / 2, y: (b?.y ?? 0) + (b?.height ?? 0) / 2 };
    };
    const shots = (await state(page)).shotsFired;

    // Held 24 ticks, 0.4 s of game time: long enough that a press on the game would fire.
    const on = await corner();
    await page.mouse.move(on.x, on.y);
    await page.mouse.down();
    await expect.poll(async () => (await state(page)).fullscreen).toBe(true);
    await ticksPass(page, 24);
    expect((await state(page)).shotsFired, 'holding the switch fires nothing').toBe(shots);
    await page.mouse.up();
    expect(await savedFullscreen(page)).toBe(true);

    const off = await corner();
    await page.mouse.click(off.x, off.y);
    await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
    expect(await savedFullscreen(page)).toBe(false);
  });

  test('with the setting on, a click in the game goes fullscreen', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: false, fullscreen: true }));
    });
    await page.reload();
    await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
    expect((await state(page)).fullscreen).toBe(false);

    const size = page.viewportSize() ?? { width: 0, height: 0 };
    await page.mouse.click(size.width / 2, size.height / 2);
    await expect.poll(async () => (await state(page)).fullscreen).toBe(true);

    // Leaving another way, as F11 or the system does, keeps the setting and opens nothing.
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(async () => (await state(page)).fullscreen).toBe(false);
    expect(await savedFullscreen(page)).toBe(true);
    await ticksPass(page, 2);
    expect((await state(page)).settingsScreen).toBe(false);
    await page.mouse.click(size.width / 2, size.height / 2);
    await expect.poll(async () => (await state(page)).fullscreen, 'the click back in returns to fullscreen').toBe(true);
  });

  test('the corner switch hides over the settings and the map', async ({ page }) => {
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
    await expect.poll(async () => (await state(page)).touchButtons).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page)).touchButtons).toEqual(['fullscreen']);
    await page.keyboard.press('m');
    await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
    await expect.poll(async () => (await state(page)).touchButtons).toEqual([]);
  });
});
