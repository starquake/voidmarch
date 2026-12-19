import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { aimAt, state, ticksPass } from './hunt.ts';

/** What the page made for the GPU: shader programs, textures, and text measured on a canvas, counted from the start. */
interface Made {
  programs: number;
  textures: number;
  measured: number;
}

declare global {
  interface Window {
    /** The counts, once when the loading strip went, and now. */
    madeAtPlay?: Made;
    made?: Made;
  }
}

/** Counts what the page makes for the GPU, and notes the counts when the loading strip goes, at the start of play. */
async function countMade(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const made = { programs: 0, textures: 0, measured: 0 };
    window.made = made;
    const count = (proto: object, name: string, field: keyof typeof made): void => {
      const methods = proto as Record<string, (...args: unknown[]) => unknown>;
      const original = methods[name];
      if (original === undefined) {
        return;
      }
      methods[name] = function (this: unknown, ...args: unknown[]): unknown {
        made[field]++;

        return original.apply(this, args);
      };
    };
    for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      count(gl, 'createProgram', 'programs');
      count(gl, 'createTexture', 'textures');
    }
    // Phaser measures a text's font on a canvas when it makes the text.
    count(CanvasRenderingContext2D.prototype, 'getImageData', 'measured');
    document.addEventListener('DOMContentLoaded', () => {
      const strip = document.querySelector<HTMLElement>('#loading-strip');
      if (strip === null) {
        return;
      }
      // The entry module runs before DOMContentLoaded, so the strip may show already.
      let shown = !strip.hidden;
      new MutationObserver(() => {
        shown ||= !strip.hidden;
        if (shown && strip.hidden && window.madeAtPlay === undefined) {
          window.madeAtPlay = { ...made };
        }
      }).observe(strip, { attributes: true, attributeFilter: ['hidden'] });
    });
  });
}

const made = (page: Page): Promise<Made | undefined> => page.evaluate(() => (window.made === undefined ? undefined : { ...window.made }));

/** Whether the game draws with WebGL: CI's headless Firefox draws on a canvas, with no shaders to build. */
const drawsWithWebGL = (page: Page): Promise<boolean> => page.evaluate(() => document.createElement('canvas').getContext('webgl') !== null);

test('the shaders are built before the loading strip goes, so play builds none (#471)', async ({ page }) => {
  test.setTimeout(120_000);
  await countMade(page);
  await page.goto('/');
  await page.waitForFunction(() => window.madeAtPlay !== undefined && window.voidmarch?.net.status === 'online');
  test.skip(!(await drawsWithWebGL(page)), 'no WebGL, so no shaders');
  const atPlay = await page.evaluate(() => window.madeAtPlay?.programs);

  // A companion, each weapon's shots, the ship's thrust and the full map each draw with their own mix of textures.
  // The summon needs a ship in the hangar, which earlier specs on this server may have used up.
  await expect.poll(async () => (await state(page)).hangar).toBeDefined();
  const hangar = (await state(page)).hangar ?? 0;
  await page.keyboard.press('g');
  if (hangar > 0) {
    await expect.poll(async () => (await state(page)).companions.length).toBeGreaterThan(0);
  }
  const s = await state(page);
  await aimAt(page, s, s.ship.x + 100, s.ship.y);
  for (let weapon = 0; weapon < 4; weapon++) {
    await page.mouse.down();
    await ticksPass(page, 60);
    await page.mouse.up();
    await page.keyboard.press('1');
  }
  await page.keyboard.down('w');
  await ticksPass(page, 30);
  await page.keyboard.up('w');
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await ticksPass(page, 30);
  await page.keyboard.press('m');
  await ticksPass(page, 30);

  expect((await made(page))?.programs, 'shader programs built after the strip went').toBe(atPlay);
});

test('the full map opens with its sector names already made (#471)', async ({ page }) => {
  await countMade(page);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await ticksPass(page, 30);
  const before = await made(page);

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await ticksPass(page, 10);

  const after = await made(page);
  expect(after?.measured, 'texts measured as the map opened').toBe(before?.measured);
  expect(after?.textures, 'textures made as the map opened').toBe(before?.textures);
});
