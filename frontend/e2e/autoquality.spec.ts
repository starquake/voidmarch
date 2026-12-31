import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { noticesShown, recordNotices } from './notices.ts';
import { pickOption } from './settings.ts';

/** A window above 1080p at 2x: 2048x1152 device pixels at zoom 3, which Auto lowers to zoom 2 (#601, decision 6). */
test.use({ viewport: { width: 1024, height: 576 }, deviceScaleFactor: 2, effects: 'game' });

const LOWER = 'Lower resolution, to keep the game smooth. You can change it in the settings (F2).';
const EFFECTS_OFF = 'Effects off, to keep the game smooth. You can change them in the settings (F2).';

/** The canvas's size in canvas pixels, as text. */
async function canvasSize(page: Page): Promise<string> {
  return await page.locator('#game canvas').evaluate((c: HTMLCanvasElement) => `${String(c.width)}x${String(c.height)}`);
}

test('a slow game gets the lower resolution, then the effects off, each told once and remembered (#601)', async ({ page }) => {
  // 10 seconds before Auto judges, 15 to judge, and the same again after the resize: on CI's software WebGL at 2x.
  test.setTimeout(240_000);
  // ?slow pretends a graphics card that runs the game at 30 frames a second, on a development server.
  await page.goto('/?slow=30');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await recordNotices(page);
  await expect.poll(async () => (await state(page)).effects, 'Auto\'s effects, on a pretended graphics card').toBe(true);
  expect(await canvasSize(page)).toBe('2048x1152');

  await expect.poll(async () => (await state(page)).autoLow, { message: 'the lower resolution', timeout: 60_000 }).toBe(true);
  await expect.poll(() => canvasSize(page)).toBe('1365x768');
  expect((await state(page)).effects, 'the resolution goes first').toBe(true);
  expect(await noticesShown(page)).toContain(LOWER);

  await expect.poll(async () => (await state(page)).effects, { message: 'the effects off', timeout: 60_000 }).toBe(false);
  expect((await noticesShown(page)).filter((n) => n === LOWER || n === EFFECTS_OFF)).toEqual([LOWER, EFFECTS_OFF]);
  expect((await state(page)).stutters.flatMap((e) => (e.kind === 'autoQuality' ? [e.step] : []))).toEqual(['resolution', 'effects']);
  await page.keyboard.press('F2');
  await expect(page.locator('#settings-rows .settings-row', { hasText: 'Effects' })).toHaveText('Effectsauto (off)');
  await expect(page.locator('#settings-rows .settings-row', { hasText: 'Resolution' })).toHaveText('Resolutionauto (low)');
  await page.keyboard.press('Escape');

  // Remembered, and not told again.
  await page.goto('/?slow=30');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await recordNotices(page);
  expect(await canvasSize(page)).toBe('1365x768');
  expect(await state(page)).toMatchObject({ autoLow: true, effects: false, autoSteps: { resolution: true, effects: true } });

  // Picking Auto again forgets the step (decision 11), and the slow frames before the pick don't count (decision 4).
  await expect.poll(async () => (await state(page)).autoQuality.full, { message: '15 seconds of slow play', timeout: 60_000 }).toBe(true);
  await pickOption(page, 'Resolution', 'low');
  await pickOption(page, 'Resolution', 'auto (full)');
  await expect.poll(() => canvasSize(page)).toBe('2048x1152');
  expect(await state(page)).toMatchObject({ autoSteps: { resolution: false, effects: true }, autoQuality: { full: false, pending: false } });
  expect((await state(page)).stutters.filter((e) => e.kind === 'autoQuality')).toEqual([]);
  expect((await noticesShown(page)).filter((n) => n === LOWER || n === EFFECTS_OFF)).toEqual([]);
});
