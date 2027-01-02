import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { pickOption } from './settings.ts';

test.use({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1.5 });

test('at 150% scaling the canvas has one pixel per device pixel', async ({ page }) => {
  // One boot: the whole test took up to 43 s on a busy machine (#647).
  test.setTimeout(60_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');

  const canvas = await page.locator('#game canvas').evaluate((c: HTMLCanvasElement) => ({
    width: c.width,
    height: c.height,
    cssWidth: c.getBoundingClientRect().width,
  }));
  expect(canvas).toEqual({ width: 1440, height: 810, cssWidth: 960 });

  // 1440x810 holds the 640x360 area 2.25 times; pixel-perfect rounds down (#475).
  expect(await page.evaluate(() => window.voidmarch?.zoom)).toBe(2);
});

test('at 150% scaling low resolution shows the same view, at the full zoom over 1.5 (#475)', async ({ page }) => {
  // One boot, up to 25 s on a busy machine (#627), then the settings' clicks, about 4 s each on a busy page (#629).
  test.setTimeout(60_000);
  await page.goto('/');
  // Online comes after the boot's first frame, which waits for the GPU (#471): slow on a busy machine, so only the test's time bounds it.
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  const view = async () => {
    const s = await state(page);

    return { zoom: Math.round(s.zoom * 1000) / 1000, width: Math.round(s.view.width), height: Math.round(s.view.height) };
  };
  await expect.poll(view).toEqual({ zoom: 2, width: 720, height: 405 });

  await pickOption(page, 'Resolution', 'low');
  // A 960x540 canvas: its own whole zoom would be 1, a view of 960x540.
  await expect.poll(view).toEqual({ zoom: 1.333, width: 720, height: 405 });
});

test('the mouse still aims where it points at 150%', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  const box = await page.locator('#game canvas').boundingBox();
  if (box === null) {
    throw new Error('canvas has no bounding box');
  }

  await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() => Math.abs(window.voidmarch?.ship.angle ?? 9))).toBeLessThan(0.2);
});
