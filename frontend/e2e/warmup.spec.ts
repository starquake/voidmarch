import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { aimAt, collectNearest, killDrops, shootOneDown, state, ticksPass } from './hunt.ts';
import { changeOption } from './settings.ts';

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
    /** The shaders built before the strip went, by Phaser's name for each. */
    shadersBeforePlay?: string[];
    /** How many times a derelict came into view: each one makes its label, a text (#471, decision 3). */
    derelictsShown?: number;
  }
}

/** The counts, with how many times a derelict had come into view when they were taken. */
interface Counted {
  made: Made | undefined;
  derelictsShown: number;
}

/**
 * The counts and the derelicts that go with them. The debug state lists a
 * derelict a frame after it shows, so they are read two frames on, and the
 * counts again: they must not have moved in between.
 */
async function counted(page: Page): Promise<Counted> {
  return await page.evaluate(async () => {
    const frame = (): Promise<number> => new Promise(requestAnimationFrame);
    for (;;) {
      const textures = window.made?.textures;
      await frame();
      await frame();
      if (window.made?.textures === textures) {
        return { made: window.made === undefined ? undefined : { ...window.made }, derelictsShown: window.derelictsShown ?? 0 };
      }
    }
  });
}

/** Phaser's Text makes a texture for its canvas, and another when the constructor sets its text; later texts reuse it. */
const TEXTURES_PER_TEXT = 2;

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
    const shaders: string[] = [];
    window.shadersBeforePlay = shaders;
    for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const methods = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
      const original = methods.shaderSource;
      if (original === undefined) {
        continue;
      }
      methods.shaderSource = function (this: unknown, ...args: unknown[]): unknown {
        const name = /SHADER_NAME (\S+)__FRAGMENT/.exec(String(args[1]))?.[1];
        if (name !== undefined && window.madeAtPlay === undefined) {
          shaders.push(name);
        }

        return original.apply(this, args);
      };
    }
    // Phaser measures a text's font on a canvas when it makes the text.
    count(CanvasRenderingContext2D.prototype, 'getImageData', 'measured');
    // Read every frame, so a derelict that comes and goes between two counts is still counted.
    let drawn = new Set<number>();
    window.derelictsShown = 0;
    const watchDerelicts = (): void => {
      const now = new Set((window.voidmarch?.derelicts ?? []).map((d) => d.id));
      for (const id of now) {
        if (!drawn.has(id)) {
          window.derelictsShown = (window.derelictsShown ?? 0) + 1;
        }
      }
      drawn = now;
      requestAnimationFrame(watchDerelicts);
    };
    requestAnimationFrame(watchDerelicts);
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

  // Each weapon's shots, the ship's thrust and the full map each draw with their own mix of textures.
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

// The game's own default Effects: off on a software renderer, as in CI's Chromium (#234), so the bloom first draws when turned on.
test.describe("with the game's own default effects", () => {
  test.use({ effects: 'game' });

  test('turning Effects on builds no shader, and a part on the ground makes no texture (#471)', async ({ page }) => {
    test.setTimeout(420_000);
    await countMade(page);
    await page.goto('/');
    await page.waitForFunction(() => window.madeAtPlay !== undefined && window.voidmarch?.net.status === 'online');
    test.skip(!(await drawsWithWebGL(page)), 'no WebGL, so no shaders');
    const before = await counted(page);
    // Only a part this player owns already glows, so a glowing pickup can't be counted on: the glow's shader is checked by name.
    const shaders = await page.evaluate(() => window.shadersBeforePlay ?? []);
    expect(shaders.filter((name) => name.startsWith('FilterGlow')), "the pickups' glow shader, built before play").toHaveLength(1);

    // Off and on, ending on, whichever the page started with: on, the world draws through the bloom.
    const seen = new Set([(await state(page)).effects]);
    while (!seen.has(false) || !(await state(page)).effects) {
      await changeOption(page, 'Effects');
      seen.add((await state(page)).effects);
    }
    await ticksPass(page, 30);
    // Textures aren't counted here: Phaser's pool of render targets may resize an old one of another size, which makes a texture.
    expect((await made(page))?.programs, 'shader programs built as Effects went off and on').toBe(before.made?.programs);

    // The E2E server drops a part for every kill (DROP_CHANCE=1).
    const owned = Object.keys((await state(page)).unlocks).length;
    await shootOneDown(page);
    await expect
      .poll(async () => {
        const now = await state(page);

        return killDrops(now).length > 0 || Object.keys(now.unlocks).length > owned;
      })
      .toBe(true);
    const dropped = await counted(page);
    const collected = await collectNearest(page, owned);

    const after = await counted(page);
    expect(after.made?.programs, 'shader programs built during play').toBe(before.made?.programs);
    if (collected) {
      const labels = (after.derelictsShown - dropped.derelictsShown) * TEXTURES_PER_TEXT;
      expect(after.made?.textures, "textures made while the part was on the ground, besides new derelicts' labels").toBe((dropped.made?.textures ?? 0) + labels);
    } else {
      // A ship that goes down shows DOWN, a text made then (#471, decision 3).
      test.info().annotations.push({ type: 'not checked', description: 'the ship went down before it took the part, so its textures were not counted' });
    }
  });
});
