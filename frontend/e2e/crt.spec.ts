import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

import { drawnAt, glassFor, glassInset, offGlass, type Glass } from '../src/sim/crt.ts';
import { touchLayout } from '../src/sim/touch.ts';
import { CRT_BEZEL_RGB, CRT_SHADOW } from '../src/sim/tuning.ts';

declare global {
  interface Window {
    /** The shader programs, framebuffers and textures the page made, counted from the start. */
    programsMade?: number;
    /** How many of the next reads of the screen come back black. */
    blackReads?: number;
  }
}

/** A ring of sky round the ship at zoom 2, in canvas pixels, clear of its hull and shield and inside the glow's reach, and the least the glow lights it (about 1.4 as measured). */
const GLOW_RING_FROM = 48;
const GLOW_RING_TO = 60;
const GLOW_RING_GAIN = 1.2;
/** How far from its start the ship flies first, in world units: a ship's length and the ring clear of it. */
const GLOW_AWAY = 250;
/** The game time between two readings of the ship's place: a sixth of a second of ticks. */
const GLOW_REST_TICKS = 10;

const online = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
};

const screenRow = (page: Page) => page.locator('#settings-rows .settings-row', { hasText: 'Retro look' });

/** Clicks the Retro look row until it says value, and closes the settings. */
async function pickLook(page: Page, value: string): Promise<void> {
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  for (let i = 0; i < 3 && (await screenRow(page).textContent()) !== `Retro look${value}`; i++) {
    await screenRow(page).click();
  }
  await expect(screenRow(page)).toHaveText(`Retro look${value}`);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
}

const savedView = (page: Page): Promise<unknown> => page.evaluate(() => JSON.parse(localStorage.getItem('voidmarch.view') ?? '{}') as unknown);

/** Without WebGL nothing draws the look: a click on its row leaves it off. */
async function lookStaysOff(page: Page): Promise<void> {
  await page.keyboard.press('F2');
  await expect(screenRow(page)).toHaveText('Retro lookoff');
  await screenRow(page).click();
  await page.keyboard.press('ArrowLeft');
  await expect(screenRow(page)).toHaveText('Retro lookoff');
  expect((await state(page)).look).toBe('off');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
}

/** How far the aim is from the world point the picture shows under the mouse at (x, y). */
async function aimOff(page: Page, x: number, y: number, curved: boolean): Promise<number> {
  const [s, want] = [await state(page), await shownAt(page, x, y, curved)];

  return Math.hypot(s.aim.x - want.x, s.aim.y - want.y);
}

/** The world point the picture shows under the mouse at (x, y): through the glass when curved, else straight down. */
async function shownAt(page: Page, x: number, y: number, curved: boolean): Promise<{ x: number; y: number }> {
  const s = await state(page);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const drawn = drawnAt(glassFor(curved ? 'crt' : 'off', size.width, size.height), x, y, { x: 0, y: 0 });

  return { x: s.view.x + drawn.x / s.zoom, y: s.view.y + drawn.y / s.zoom };
}

test.describe('the game\'s own look', () => {
  test.use({ look: 'game' });

  test('the screen starts as a CRT, plain on software WebGL or without WebGL, and Off is remembered (#600)', async ({ page }) => {
    await online(page);
    const s = await state(page);
    const first = !s.webgl || s.softwareRenderer ? 'off' : 'crt';
    expect(s.look, 'the look nobody picked follows the renderer').toBe(first);
    expect(await savedView(page), 'and is not saved').not.toHaveProperty('look');
    if (!s.webgl) {
      await lookStaysOff(page);
      expect(await savedView(page), 'and a click saves no look').not.toHaveProperty('look');

      return;
    }

    await pickLook(page, 'CRT');
    await expect.poll(async () => (await state(page)).look).toBe('crt');
    await pickLook(page, 'off');
    await expect.poll(async () => (await state(page)).look).toBe('off');
    await page.reload();
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    expect((await state(page)).look, 'the picked look wins over the renderer\'s').toBe('off');
    await page.keyboard.press('F2');
    await expect(screenRow(page)).toHaveText('Retro lookoff');
  });
});

test.describe('on the curved glass', () => {
  test.use({ look: 'crt' });

  test('the aim lands on what shows under the mouse near a corner, and the HUD stays on the glass (#600)', async ({ page }) => {
    await online(page);
    const size = page.viewportSize() ?? { width: 0, height: 0 };
    const inset = glassInset(glassFor('crt', size.width, size.height));
    expect(inset).toBeGreaterThan(0);
    // Near the top left corner, on the glass, and near the bottom right one.
    const corners = [
      [40, 30],
      [size.width - 35, size.height - 45],
    ] as const;
    if (!(await state(page)).webgl) {
      // A plain canvas draws no glass, so the saved look counts as off: nothing bends and nothing moves in.
      expect((await state(page)).look, 'the look is off without WebGL').toBe('off');
      for (const [x, y] of corners) {
        await page.mouse.move(x, y);
        await expect.poll(() => aimOff(page, x, y, false), `the aim at ${String(x)},${String(y)} is straight`).toBeLessThan(0.5);
      }
      const plain = await state(page);
      expect(plain.hudText.x + plain.hudText.width, 'the key hint stays in its corner').toBeGreaterThan(size.width - inset);
      expect((await page.locator('#hud-gauge').boundingBox())?.x, 'and so does the gauge').toBe(12);
      await lookStaysOff(page);
      expect(await savedView(page), 'the saved look waits for a browser with WebGL').toHaveProperty('look', 'crt');

      return;
    }
    for (const [x, y] of corners) {
      await page.mouse.move(x, y);
      await expect.poll(() => aimOff(page, x, y, true), `the aim at ${String(x)},${String(y)} goes through the glass`).toBeLessThan(0.5);
      expect(await aimOff(page, x, y, false), 'which is not where a flat screen would put it').toBeGreaterThan(3);
    }

    const s = await state(page);
    expect(s.hudText.x + s.hudText.width, 'the key hint moves in from the corner').toBeLessThanOrEqual(size.width - inset);
    expect(s.hudText.y + s.hudText.height).toBeLessThanOrEqual(size.height - inset);
    const gauge = await page.locator('#hud-gauge').boundingBox();
    expect(gauge?.x ?? 0, 'and so does the gauge').toBeGreaterThanOrEqual(inset);
    expect((gauge?.y ?? 0) + (gauge?.height ?? 0)).toBeLessThanOrEqual(size.height - inset);

    await pickLook(page, 'off');
    await page.mouse.move(40, 30);
    await expect.poll(() => aimOff(page, 40, 30, false), 'with the look off the aim is straight again').toBeLessThan(0.5);
    expect((await page.locator('#hud-gauge').boundingBox())?.x, 'and the gauge is back in its corner').toBe(12);
  });
});

/** The point on the ray from the screen's middle toward angle that is off the glass by px, found by halving: offGlass grows along the ray. */
function onRay(glass: Glass, width: number, height: number, angle: number, px: number): { x: number; y: number } {
  const at = (reach: number): { x: number; y: number } => ({ x: width / 2 + Math.cos(angle) * reach, y: height / 2 + Math.sin(angle) * reach });
  let [near, far] = [0, Math.hypot(width, height)];
  for (let i = 0; i < 40; i++) {
    const mid = (near + far) / 2;
    const point = at(mid);
    if (offGlass(glass, point.x, point.y) < px) {
      near = mid;
    } else {
      far = mid;
    }
  }
  const point = at(near);

  return { x: Math.round(point.x), y: Math.round(point.y) };
}

test.describe('on the curved glass with touch controls', () => {
  test.use({ look: 'crt', hasTouch: true });

  test('the page\'s boxes follow the top row onto the glass (#549, #600)', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/?touch=1');
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    const flat = touchLayout(390, 1);
    const read = () =>
      page.evaluate(() => {
        const style = document.documentElement.style;

        return { edge: parseFloat(style.getPropertyValue('--touch-edge')), topRow: parseFloat(style.getPropertyValue('--touch-top-row')) };
      });
    if (!(await state(page)).webgl) {
      expect(await read(), 'a plain canvas draws no glass, so nothing moves').toEqual({ edge: flat.edge, topRow: flat.topRowBottom });

      return;
    }
    const inset = glassInset(glassFor('crt', 844, 390));
    const shown = await read();
    expect(shown.edge, 'the left edge moves in by the glass\'s inset').toBeCloseTo(flat.edge + inset, 3);
    expect(shown.topRow, 'the top row\'s bottom moves down with the buttons').toBeGreaterThan(flat.topRowBottom);
  });
});

test.describe('the picture and the mapping', () => {
  // A screen large enough for the bezel, the bow and the round corners to be several pixels each.
  test.use({ look: 'crt', viewport: { width: 1280, height: 720 } });

  test('the shader draws the glass\'s edge where the aim\'s mapping puts it, round corners and bow included (#600)', async ({ page }) => {
    // Without effects, so no vignette darkens the bezel.
    await page.goto('/?effects=0');
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    test.skip(!(await state(page)).webgl, 'no WebGL, so no shader to compare');
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const glass = glassFor('crt', width, height);
    // Past the bezel's lighter lip its color is flat; just inside the glass the picture shows.
    const out = (CRT_SHADOW * glass.unit) / 2 + 2.5;
    // All the way round, and straight at the four corners, where the bow is largest.
    const rays = [
      ...Array.from({ length: 32 }, (_, i) => (i / 32) * 2 * Math.PI + 0.05),
      ...[1, -1].flatMap((x) => [1, -1].map((y) => Math.atan2(y * height, x * width))),
    ];
    const outside = rays.map((angle) => onRay(glass, width, height, angle, out));
    const inside = rays.map((angle) => onRay(glass, width, height, angle, -2.5));
    for (const p of outside) {
      expect(p.x >= 0 && p.x < width && p.y >= 0 && p.y < height, 'the bezel is wide enough to probe').toBe(true);
    }
    const shot = (await page.screenshot()).toString('base64');
    const colors = await page.evaluate(
      async ([png, points]) => {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        context?.drawImage(bitmap, 0, 0);

        return points.map((p) => [...(context?.getImageData(p.x, p.y, 1, 1).data ?? [])].slice(0, 3));
      },
      [shot, [...outside, ...inside]] as const,
    );
    const bezel = CRT_BEZEL_RGB.map((c) => c * 255);
    const offBezel = (color: number[] | undefined): number => Math.max(...bezel.map((c, i) => Math.abs((color?.[i] ?? 0) - c)));
    outside.forEach((p, i) => {
      expect(offBezel(colors[i]), `the bezel shows at ${String(p.x)},${String(p.y)}`).toBeLessThan(3);
    });
    // A star or a HUD item may happen to have the bezel's color at one point, so most count.
    const pictures = inside.filter((_, i) => offBezel(colors[outside.length + i]) > 6).length;
    expect(pictures, 'the picture shows just inside the glass, all the way round').toBeGreaterThanOrEqual(inside.length - 2);
  });
});

test.describe('the glow', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  /** The mean linear light of the screenshot's green between two distances from a point. */
  async function ringLight(page: Page, center: { x: number; y: number }, from: number, to: number): Promise<number> {
    const shot = (await page.screenshot()).toString('base64');

    return page.evaluate(
      async ([png, at, near, far]) => {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        const side = Math.ceil(far) * 2;
        const data = context?.getImageData(Math.round(at.x) - side / 2, Math.round(at.y) - side / 2, side, side).data ?? new Uint8ClampedArray();
        let sum = 0;
        let count = 0;
        for (let y = 0; y < side; y++) {
          for (let x = 0; x < side; x++) {
            const distance = Math.hypot(x - side / 2, y - side / 2);
            if (distance >= near && distance < far) {
              sum += ((data[(y * side + x) * 4 + 1] ?? 0) / 255) ** 2.2;
              count++;
            }
          }
        }

        return sum / Math.max(1, count);
      },
      [shot, center, from, to] as const,
    );
  }

  test('lights the dark sky beside the ship, which the plain picture leaves dark (#600)', async ({ page }) => {
    // CI's Chromium draws in software and is slow at this size.
    test.setTimeout(90_000);
    // Without effects, so only the look's own glow can light the sky.
    await page.goto('/?effects=0');
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    test.skip(!(await state(page)).webgl, 'no WebGL, so no glow');
    // The ship turns to the mouse, and its shield with it: pointing up, both stay inside the ring. The mouse stays close, since the camera leans toward it.
    await page.mouse.move(640, 330);
    await expect.poll(async () => Math.abs((await state(page)).ship.angle + Math.PI / 2), 'the ship points up').toBeLessThan(0.05);
    // Away from where every ship starts: a ship an earlier test left there would show through the ring.
    await page.keyboard.down('d');
    await expect.poll(async () => (await state(page)).ship.x, 'the ship flies right').toBeGreaterThan(GLOW_AWAY);
    await page.keyboard.up('d');
    // The ship coasts to a stop and the camera eases after it: its place on the screen is read once it rested for three readings in a row.
    const placed = async (): Promise<{ x: number; y: number; worldX: number; worldY: number }> => {
      const s = await state(page);

      return { ...s.shipOnCanvas, worldX: s.ship.x, worldY: s.ship.y };
    };
    let ship = await placed();
    let calm = 0;
    await expect
      .poll(
        async () => {
          await ticksPass(page, GLOW_REST_TICKS);
          const before = ship;
          ship = await placed();
          const moved = Math.hypot(ship.x - before.x, ship.y - before.y) + Math.hypot(ship.worldX - before.worldX, ship.worldY - before.worldY);
          calm = moved < 0.01 ? calm + 1 : 0;

          return calm;
        },
        { message: 'the ship rests on the screen', intervals: [0], timeout: 30_000 },
      )
      .toBeGreaterThanOrEqual(3);
    const plain = await ringLight(page, ship, GLOW_RING_FROM, GLOW_RING_TO);
    await pickLook(page, 'scanlines');
    expect((await state(page)).strongLook).toBe(true);
    await expect.poll(() => ringLight(page, ship, GLOW_RING_FROM, GLOW_RING_TO), 'the ring round the ship is lit').toBeGreaterThan(plain * GLOW_RING_GAIN);
  });
});

test.describe('a filter that drew black', () => {
  test.use({ look: 'crt' });

  test('the row tries a CRT marked broken again, and an open settings screen follows the check (#600)', async ({ page }) => {
    await page.addInitScript(() => {
      // Marked broken once, on the first load only: the row clears it.
      if (sessionStorage.getItem('marked') === null) {
        sessionStorage.setItem('marked', '1');
        localStorage.setItem('voidmarch.crtBroken.1', '1');
      }
      window.blackReads = 0;
      for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        const methods = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
        for (const name of ['createProgram', 'createFramebuffer', 'createTexture']) {
          const make = methods[name];
          if (make !== undefined) {
            methods[name] = function (this: unknown, ...args: unknown[]): unknown {
              window.programsMade = (window.programsMade ?? 0) + 1;

              return make.apply(this, args);
            };
          }
        }
        const original = methods.readPixels;
        if (original === undefined) {
          continue;
        }
        methods.readPixels = function (this: unknown, ...args: unknown[]): unknown {
          if ((window.blackReads ?? 0) > 0) {
            window.blackReads = (window.blackReads ?? 0) - 1;

            return undefined;
          }

          return original.apply(this, args);
        };
      }
    });
    await online(page);
    test.skip(!(await state(page)).webgl, 'no WebGL, so no filter to mark');
    const broken = (): Promise<string | null> => page.evaluate(() => localStorage.getItem('voidmarch.crtBroken.1'));
    expect((await state(page)).look, 'a CRT marked broken counts as off').toBe('off');
    expect(await savedView(page), 'and the saved look stays').toHaveProperty('look', 'crt');

    // The start's own check of the bloom reads the screen too, some frames in: it must be over before a read is made black.
    await expect.poll(async () => (await state(page)).screenReads, 'the start has checked the bloom').toBeGreaterThan(0);
    // The check reads nine places: the first read after the click comes back black, the next is the real screen.
    await page.keyboard.press('F2');
    await expect(screenRow(page)).toHaveText('Retro lookoff');
    const made = await page.evaluate(() => {
      window.blackReads = 9;

      return window.programsMade;
    });
    expect(made, 'the page counts what it makes').toBeGreaterThan(0);
    await screenRow(page).click();
    await expect(screenRow(page), 'a click tries the look from before').toHaveText('Retro lookCRT');
    expect(await broken(), 'and forgets the mark').toBeNull();
    await expect(screenRow(page), 'the open settings follow the check that turns it off again').toHaveText('Retro lookoff');
    await expect.poll(broken, 'which marks it again').toBe('1');
    expect((await state(page)).look).toBe('off');

    // With a screen that isn't black the look stays on.
    const reads = (await state(page)).screenReads;
    await screenRow(page).click();
    await expect(screenRow(page)).toHaveText('Retro lookCRT');
    await expect.poll(async () => (await state(page)).screenReads, 'the check reads the screen again').toBeGreaterThan(reads);
    await expect(screenRow(page), 'the check passes it').toHaveText('Retro lookCRT');
    expect(await broken()).toBeNull();
    expect((await state(page)).look).toBe('crt');
    expect(await page.evaluate(() => window.programsMade), 'the boot drew the marked filter too, so trying it again built nothing (#471)').toBe(made);
  });
});

test('changing the look in play builds no shader, framebuffer or texture (#471, #600)', async ({ page }) => {
  await page.addInitScript(() => {
    window.programsMade = 0;
    for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const methods = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
      for (const name of ['createProgram', 'createFramebuffer', 'createTexture']) {
        const original = methods[name];
        if (original === undefined) {
          continue;
        }
        methods[name] = function (this: unknown, ...args: unknown[]): unknown {
          window.programsMade = (window.programsMade ?? 0) + 1;

          return original.apply(this, args);
        };
      }
    }
  });
  await online(page);
  test.skip(!(await state(page)).webgl, 'no WebGL, so no shaders and no look to change');
  const frames = async (): Promise<void> => {
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) {
        await new Promise(requestAnimationFrame);
      }
    });
  };
  await frames();
  const before = await page.evaluate(() => window.programsMade);
  expect(before, 'the page counts what it makes').toBeGreaterThan(0);
  expect((await state(page)).strongLook, 'without touch controls the look is the strong one, with a glow').toBe(true);
  for (const look of ['CRT', 'scanlines', 'off']) {
    await pickLook(page, look);
    await frames();
  }
  expect(await page.evaluate(() => window.programsMade)).toBe(before);
});
