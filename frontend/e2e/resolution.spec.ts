import type { Page } from '@playwright/test';

import type { DebugState } from '../src/debug.ts';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { pickOption } from './settings.ts';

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

/** Waits until the game is online: on joining, the server places the ship 20 px from where it starts, and the camera eases after it (#536). */
async function online(page: Page): Promise<void> {
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

/** Clicks the open settings screen's row with label until it shows value. */
async function pickRow(page: Page, label: string, value: string): Promise<void> {
  const row = page.locator('#settings-rows .settings-row', { hasText: label });
  for (let i = 0; i < 3 && (await row.textContent()) !== `${label}${value}`; i++) {
    await row.click();
  }
  await expect(row).toHaveText(`${label}${value}`);
}

test.use({ viewport: { width: 960, height: 540 } });

test.describe('on a 2x screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the ship stays in the middle when the resolution switches to low and back (#444)', async ({ page }) => {
    // Software WebGL draws a 2x canvas slowly.
    test.setTimeout(60_000);
    await page.goto('/');
    await online(page);
    // From full, one click goes to low and the next to Auto, which is full here (#601).
    await pickOption(page, 'Resolution', 'full');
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
    await online(page);
    await expect.poll(() => shipFromMiddle(page)).toEqual(inMiddle(960, 540));

    await page.setViewportSize({ width: 800, height: 450 });
    await expect.poll(() => shipFromMiddle(page)).toEqual(inMiddle(800, 450));
    await aimsRight(page);
  });
});

/** The 16:9 area every screen shows, in world pixels (#475). */
const AREA = { width: 640, height: 360 };

interface Shown {
  zoom: number;
  view: { x: number; y: number; width: number; height: number };
  ship: { x: number; y: number };
  canvas: { width: number; height: number };
  /** The display's device pixels per CSS pixel. */
  dpr: number;
}

/** The two display settings that decide the zoom. */
interface Display {
  low: boolean;
  pixelPerfect: boolean;
}

/** What the camera shows once the canvas and the zoom have followed the settings in want. */
async function shownAt(page: Page, want: Display): Promise<Shown> {
  let shown: Shown | undefined;
  await expect
    .poll(async () => {
      const s = await state(page);
      const canvas = await page.locator('#game canvas').evaluate((c: HTMLCanvasElement) => ({ width: c.width, height: c.height }));
      const dpr = await page.evaluate(() => window.devicePixelRatio);
      const ratio = want.low ? 1 : dpr;
      const css = page.viewportSize() ?? { width: 0, height: 0 };
      shown = { zoom: s.zoom, view: s.view, ship: { x: s.ship.x, y: s.ship.y }, canvas, dpr };

      return (
        s.cssPixels === want.low &&
        s.pixelPerfect === want.pixelPerfect &&
        canvas.width === Math.floor(css.width * ratio) &&
        canvas.height === Math.floor(css.height * ratio) &&
        Math.abs(s.view.width * s.zoom - canvas.width) < 1
      );
    }, `the view at ${JSON.stringify(want)}`)
    .toBe(true);
  // The camera eases after the ship, which the server may place just after the start.
  const offCenter = (s: DebugState): number => Math.hypot(s.view.x + s.view.width / 2 - s.ship.x, s.view.y + s.view.height / 2 - s.ship.y);
  await expect.poll(async () => offCenter(await state(page)), 'the ship in the middle of the view').toBeLessThanOrEqual(2);
  const s = await state(page);
  if (shown === undefined) {
    throw new Error('nothing shown');
  }

  return { ...shown, zoom: s.zoom, view: s.view, ship: { x: s.ship.x, y: s.ship.y } };
}

/**
 * Checks that shown holds the whole area, centered on the ship, at the zoom
 * the mode asks for. Pixel-perfect's whole zoom is the full-resolution
 * canvas's, which low resolution shares over the display's ratio (#475).
 */
function holdsTheArea(shown: Shown, want: Display, what: string): void {
  const { view, ship, zoom, canvas, dpr } = shown;
  expect(view.width, `${what}: the view's width`).toBeGreaterThanOrEqual(AREA.width - 0.01);
  expect(view.height, `${what}: the view's height`).toBeGreaterThanOrEqual(AREA.height - 0.01);
  expect(Math.abs(view.x + view.width / 2 - ship.x), `${what}: the ship across`).toBeLessThanOrEqual(2);
  expect(Math.abs(view.y + view.height / 2 - ship.y), `${what}: the ship down`).toBeLessThanOrEqual(2);
  const scale = want.low ? dpr : 1;
  const full = { zoom: zoom * scale, width: canvas.width * scale, height: canvas.height * scale };
  if (want.pixelPerfect && Math.min(full.width / AREA.width, full.height / AREA.height) >= 1) {
    expect(full.zoom, `${what}: a whole zoom at full resolution, not ${String(full.zoom)}`).toBeCloseTo(Math.round(full.zoom), 9);
    const next = Math.min(full.width / (full.zoom + 1) / AREA.width, full.height / (full.zoom + 1) / AREA.height);
    expect(next, `${what}: the next whole zoom would hide part of the area`).toBeLessThan(1);
  } else {
    expect(Math.min(view.width / AREA.width, view.height / AREA.height), `${what}: the area fills the tighter side`).toBeCloseTo(1, 2);
  }
}

/** Clicks the settings row with label on the open settings screen, and reads the zoom two frames later: before any easing (#475). */
async function zoomRightAfter(page: Page, label: string): Promise<number | undefined> {
  return await page.evaluate(async (text) => {
    const frame = (): Promise<number> => new Promise(requestAnimationFrame);
    const row = [...document.querySelectorAll<HTMLElement>('#settings-rows .settings-row')].find((r) => r.textContent.includes(text));
    if (row === undefined) {
      throw new Error(`no ${text} row`);
    }
    row.click();
    await frame();
    await frame();

    return window.voidmarch?.zoom;
  }, label);
}

/** Clicks the settings rows until Resolution and Pixel-perfect read as in want. */
async function setDisplay(page: Page, want: Display): Promise<void> {
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await pickRow(page, 'Resolution', want.low ? 'low' : 'full');
  await pickRow(page, 'Pixel-perfect', want.pixelPerfect ? 'on' : 'off');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
}

// The unit tests in src/sim/zoom.test.ts cover the other screen shapes.
const SCREENS = [
  { name: 'a 2x laptop between two whole zooms', viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 },
  { name: 'a phone in portrait', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
];

for (const screen of SCREENS) {
  test.describe(`on ${screen.name}`, () => {
    test.use({ viewport: screen.viewport, deviceScaleFactor: screen.deviceScaleFactor });

    test('the whole 640x360 area shows, centered on the ship, at both resolutions and in both modes (#475)', async ({ page }) => {
      // Software WebGL draws a large canvas slowly, and the settings change three times.
      test.setTimeout(90_000);
      await page.goto('/');
      await online(page);

      const order: Display[] = [
        { low: false, pixelPerfect: true },
        { low: false, pixelPerfect: false },
        { low: true, pixelPerfect: false },
        { low: true, pixelPerfect: true },
      ];
      const seen: Shown[] = [];
      for (const display of order) {
        if (seen.length > 0) {
          await setDisplay(page, display);
        }
        const shown = await shownAt(page, display);
        holdsTheArea(shown, display, JSON.stringify(display));
        seen.push(shown);
      }
      const [fullOn, fullOff, lowOff, lowOn] = seen;
      const size = (shown: Shown | undefined): { width: number; height: number } => ({ width: Math.round(shown?.view.width ?? 0), height: Math.round(shown?.view.height ?? 0) });
      expect(size(lowOff), 'with pixel-perfect off, low shows the view full does').toEqual(size(fullOff));
      expect(size(lowOn), 'with pixel-perfect on, too: only the sharpness changes').toEqual(size(fullOn));
    });
  });
}

test.describe('on a 1x screen between two whole zooms', () => {
  test.use({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });

  test('Pixel-perfect switches the zoom at once, and is remembered (#475)', async ({ page }) => {
    // Two boots, each waiting for the GPU to build the shaders (#471): often 13 to 19 s each on a busy machine.
    test.setTimeout(60_000);
    await page.goto('/');
    await online(page);
    expect((await shownAt(page, { low: false, pixelPerfect: true })).zoom).toBe(1);

    await page.keyboard.press('F2');
    await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
    expect(await zoomRightAfter(page, 'Pixel-perfect'), 'off, two frames after the click').toBe(1.25);
    await page.keyboard.press('Escape');

    await page.reload();
    await online(page);
    expect((await shownAt(page, { low: false, pixelPerfect: false })).zoom, 'off after a reload').toBe(1.25);
    await page.keyboard.press('F2');
    await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
    expect(await zoomRightAfter(page, 'Pixel-perfect'), 'on, two frames after the click').toBe(1);
  });
});
