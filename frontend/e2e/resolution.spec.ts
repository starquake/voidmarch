import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

interface Placement {
  dx: number;
  dy: number;
  canvas: { width: number; height: number };
}

/**
 * Where the ship is drawn, in CSS pixels from the middle of the window, and
 * the canvas's size on the page. With switchResolution, it first clicks the
 * Resolution row on the open settings screen and reads two frames after the
 * zoom changes: too soon for the camera's easing to bring the ship back (#444).
 */
async function shipFromMiddle(page: Page, switchResolution = false): Promise<Placement> {
  return await page.evaluate(async (click) => {
    const frame = (): Promise<number> => new Promise(requestAnimationFrame);
    if (click) {
      const before = window.voidmarch?.zoom;
      const row = [...document.querySelectorAll<HTMLElement>('#settings-rows .settings-row')].find((r) => r.textContent.includes('Resolution'));
      if (row === undefined) {
        throw new Error('no Resolution row');
      }
      row.click();
      while (window.voidmarch?.zoom === before) {
        await frame();
      }
      await frame();
      await frame();
    }
    const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
    const at = window.voidmarch?.shipOnCanvas;
    if (canvas === null || at === undefined) {
      throw new Error('no canvas or no game state');
    }
    const r = canvas.getBoundingClientRect();

    return {
      dx: Math.round(r.left + (at.x * r.width) / canvas.width - window.innerWidth / 2),
      dy: Math.round(r.top + (at.y * r.height) / canvas.height - window.innerHeight / 2),
      canvas: { width: r.width, height: r.height },
    };
  }, switchResolution);
}

/** The ship drawn within a few CSS pixels of the middle of a canvas that fills a window of width by height. */
function inMiddle(width: number, height: number): unknown {
  return { dx: expect.closeTo(0, -1), dy: expect.closeTo(0, -1), canvas: { width, height } };
}

/** Switches the Resolution setting the way a player does, on the settings screen, and reads where the ship is right after. */
async function switchResolution(page: Page): Promise<Placement> {
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const placed = await shipFromMiddle(page, true);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);

  return placed;
}

/** Points the mouse right of the middle of the window, and checks that the ship turns to it. */
async function aimsRight(page: Page): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.move(width / 2 + 200, height / 2);
  await expect.poll(() => page.evaluate(() => Math.abs(window.voidmarch?.ship.angle ?? 9)), 'the ship aims at the mouse').toBeLessThan(0.2);
}

test.use({ viewport: { width: 960, height: 540 } });

test.describe('on a 2x screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the ship stays in the middle when the resolution switches to low and back (#444)', async ({ page }) => {
    // Software WebGL draws a 2x canvas slowly.
    test.setTimeout(60_000);
    await page.goto('/');
    await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
    await expect.poll(() => shipFromMiddle(page)).toEqual(inMiddle(960, 540));

    expect(await switchResolution(page), 'low resolution, at once').toEqual(inMiddle(960, 540));
    expect((await state(page)).cssPixels).toBe(true);
    await aimsRight(page);

    expect(await switchResolution(page), 'full resolution, at once').toEqual(inMiddle(960, 540));
    expect((await state(page)).cssPixels).toBe(false);
  });
});

test.describe('on a 1x screen', () => {
  test.use({ deviceScaleFactor: 1 });

  test('the canvas follows the window when it gets smaller (#444)', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
    await expect.poll(() => shipFromMiddle(page)).toEqual(inMiddle(960, 540));

    await page.setViewportSize({ width: 800, height: 450 });
    await expect.poll(() => shipFromMiddle(page)).toEqual(inMiddle(800, 450));
    await aimsRight(page);
  });
});
