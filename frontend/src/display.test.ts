import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allBlack, blankSamples, drawnResolution, enlargedSize, renderSize, type RenderSize } from './display.ts';

const RESOLUTIONS = ['full', 'low', 'autoLow'] as const;

/** The canvas and the scale manager's zoom, which shows it at CSS size. */
const canvas = (size: RenderSize): { width: number; height: number; zoom: number } => ({ width: size.width, height: size.height, zoom: size.zoom });

test('the canvas is as large as the device pixels it covers', () => {
  assert.deepEqual(canvas(renderSize(1280, 720, 1.5, 'full', true)), { width: 1920, height: 1080, zoom: 1 / 1.5 });
  assert.deepEqual(canvas(renderSize(1440, 900, 2, 'full', true)), { width: 2880, height: 1800, zoom: 0.5 });
  assert.deepEqual(canvas(renderSize(960, 540, 1, 'full', true)), { width: 960, height: 540, zoom: 1 });
});

test('fractional device sizes round down, so the canvas never overflows the window', () => {
  for (const resolution of RESOLUTIONS) {
    const size = renderSize(1281, 721, 1.25, resolution, true);
    assert.ok(size.width * size.zoom <= 1281 + 1e-9, `${resolution}: ${String(size.width * size.zoom)}`);
    assert.ok(size.height * size.zoom <= 721 + 1e-9, `${resolution}: ${String(size.height * size.zoom)}`);
  }
  assert.deepEqual(canvas(renderSize(1281, 721, 1.25, 'full', true)), { width: 1601, height: 901, zoom: 0.8 });
});

test('a missing or broken ratio counts as 1', () => {
  for (const dpr of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.deepEqual(renderSize(800, 600, dpr, 'full', true), { width: 800, height: 600, zoom: 1, ratio: 1, cameraZoom: 1 });
  }
});

test('a collapsed window still gets a 1-pixel canvas', () => {
  for (const resolution of RESOLUTIONS) {
    const size = renderSize(0, 0, 2, resolution, true);
    assert.equal(size.width, 1, resolution);
    assert.equal(size.height, 1, resolution);
  }
});

test('the player\'s low resolution renders at CSS pixels, a quarter of the pixels on a 2x screen', () => {
  assert.deepEqual(renderSize(1000, 600, 2, 'low', true), { width: 1000, height: 600, zoom: 1, ratio: 1, cameraZoom: 1.5 });
});

/** Decision 6's table (#601): Auto's lower size for each screen, in device pixels. */
const AUTO_LOW: { name: string; css: { width: number; height: number }; dpr: number; canvas: string; cameraZoom: number }[] = [
  { name: '4K', css: { width: 3840, height: 2160 }, dpr: 1, canvas: '1920x1080', cameraZoom: 3 },
  { name: '4K at 2x', css: { width: 1920, height: 1080 }, dpr: 2, canvas: '1920x1080', cameraZoom: 3 },
  { name: '1440p', css: { width: 2560, height: 1440 }, dpr: 1, canvas: '1920x1080', cameraZoom: 3 },
  { name: 'ultrawide', css: { width: 3440, height: 1440 }, dpr: 1, canvas: '2580x1080', cameraZoom: 3 },
  { name: 'the laptop of #143', css: { width: 1520, height: 949 }, dpr: 1.5, canvas: '1520x949', cameraZoom: 2 },
  { name: '16:10 just above 1080p', css: { width: 1920, height: 1200 }, dpr: 1, canvas: '1280x800', cameraZoom: 2 },
  { name: 'phone, landscape', css: { width: 844, height: 390 }, dpr: 3, canvas: '1688x780', cameraZoom: 2 },
];

for (const screen of AUTO_LOW) {
  test(`Auto's lower resolution on a ${screen.name} screen keeps a whole zoom and the same view (#601, decision 6)`, () => {
    const full = renderSize(screen.css.width, screen.css.height, screen.dpr, 'full', true);
    const low = renderSize(screen.css.width, screen.css.height, screen.dpr, 'autoLow', true);
    assert.equal(`${String(low.width)}x${String(low.height)}`, screen.canvas);
    assert.equal(low.cameraZoom, screen.cameraZoom);
    assert.ok(Math.abs(low.width / low.cameraZoom - full.width / full.cameraZoom) <= 1, 'the same width of the world');
    assert.ok(Math.abs(low.height / low.cameraZoom - full.height / full.cameraZoom) <= 1, 'the same height of the world');
    assert.ok(Math.abs(low.width * low.zoom - screen.css.width) < 1, 'it fills the window');
    assert.ok(Math.abs(low.ratio / screen.dpr - low.cameraZoom / full.cameraZoom) < 1e-9, 'the HUD scales with it');
  });
}

test('with pixel-perfect off, Auto\'s lower resolution takes the same share of the full zoom', () => {
  const full = renderSize(1440, 900, 2, 'full', false);
  const low = renderSize(1440, 900, 2, 'autoLow', false);
  assert.equal(full.cameraZoom, 4.5);
  assert.equal(`${String(low.width)}x${String(low.height)}`, '1440x900');
  assert.ok(Math.abs(low.cameraZoom - 2.25) < 1e-9, String(low.cameraZoom));
});

test('at 1080p or lower, Auto\'s lower resolution is the full one (#601, decision 5)', () => {
  for (const [width, height, dpr] of [
    [1920, 1080, 1],
    [1536, 730, 1.25],
    [960, 540, 2],
    [1280, 720, 1],
  ] as const) {
    assert.deepEqual(renderSize(width, height, dpr, 'autoLow', true), renderSize(width, height, dpr, 'full', true), `${String(width)}x${String(height)} at ${String(dpr)}`);
  }
});

test('the canvas draws the player\'s pick, or on Auto its lower resolution once Auto took that step (#601)', () => {
  const none = { resolution: false, effects: false };
  const lowered = { resolution: true, effects: false };
  assert.equal(drawnResolution('auto', none), 'full');
  assert.equal(drawnResolution('auto', lowered), 'autoLow');
  assert.equal(drawnResolution('full', lowered), 'full');
  assert.equal(drawnResolution('low', lowered), 'low');
  assert.equal(drawnResolution('low', none), 'low');
});

test('a black world is told by a grid of pure black samples across the middle', () => {
  const grid = blankSamples(1000, 500);
  assert.equal(grid.length, 9);
  assert.deepEqual(grid[0], { x: 300, y: 150 });
  assert.deepEqual(grid.at(-1), { x: 700, y: 350 });
  const black = new Uint8Array([0, 0, 0, 255]);
  const space = new Uint8Array([5, 3, 10, 255]);
  assert.equal(allBlack([black, black]), true);
  assert.equal(allBlack([black, space]), false, 'the background drew somewhere');
  assert.equal(allBlack([]), false);
});

test('the half-size glow of the bloom enlarges by whole numbers, a pixel past an odd screen (#234)', () => {
  assert.deepEqual(enlargedSize({ width: 640, height: 360 }, { width: 1280, height: 720 }), { width: 1280, height: 720 });
  assert.deepEqual(enlargedSize({ width: 641, height: 361 }, { width: 1281, height: 721 }), { width: 1282, height: 722 });
  assert.deepEqual(enlargedSize({ width: 1266, height: 585 }, { width: 2532, height: 1170 }), { width: 2532, height: 1170 });
  assert.deepEqual(enlargedSize({ width: 800, height: 600 }, { width: 800, height: 600 }), { width: 800, height: 600 }, 'the same size stays');
});
