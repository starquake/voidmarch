import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderSize } from '../display.ts';
import { autoLowZoom, crosshairCell, textResolution, viewZoom } from './zoom.ts';

const VIEW = { width: 640, height: 360 };

interface Screen {
  name: string;
  css: { width: number; height: number };
  ratio: number;
  /** The zoom at full resolution with pixel-perfect on and off; low takes the same view (#475, decision 3). */
  on: number;
  off: number;
}

const SCREENS: Screen[] = [
  { name: '1080p desktop', css: { width: 1920, height: 1080 }, ratio: 1, on: 3, off: 3 },
  { name: '1440p desktop', css: { width: 2560, height: 1440 }, ratio: 1, on: 4, off: 4 },
  { name: '16:10 Retina', css: { width: 1440, height: 900 }, ratio: 2, on: 4, off: 4.5 },
  { name: 'ultrawide', css: { width: 3440, height: 1440 }, ratio: 1, on: 4, off: 4 },
  { name: 'phone, landscape', css: { width: 844, height: 390 }, ratio: 3, on: 3, off: 1170 / 360 },
  { name: 'phone, portrait', css: { width: 390, height: 844 }, ratio: 3, on: 1, off: 1170 / 640 },
  { name: '2x laptop window', css: { width: 1728, height: 1000 }, ratio: 2, on: 5, off: 5.4 },
  { name: '4K screen at 2x', css: { width: 1920, height: 1000 }, ratio: 2, on: 5, off: 2000 / 360 },
  { name: '1.25x Windows laptop', css: { width: 1536, height: 730 }, ratio: 1.25, on: 2, off: 912 / 360 },
  { name: '2x window between two zooms', css: { width: 1200, height: 700 }, ratio: 2, on: 3, off: 3.75 },
];

/** The world pixels a canvas of width by height shows at zoom. */
function shown(width: number, height: number, zoom: number): { width: number; height: number } {
  return { width: width / zoom, height: height / zoom };
}

/** The canvas and the zoom for screen at a resolution. */
function scene(screen: Screen, low: boolean, pixelPerfect: boolean): { canvas: { width: number; height: number }; zoom: number } {
  const size = renderSize(screen.css.width, screen.css.height, screen.ratio, low ? 'low' : 'full', pixelPerfect);

  return { canvas: { width: size.width, height: size.height }, zoom: size.cameraZoom };
}

const close = (a: number, b: number, within: number): boolean => Math.abs(a - b) <= within;

for (const screen of SCREENS) {
  test(`a ${screen.name} shows the whole 640x360 area, the same at both resolutions (#475)`, () => {
    for (const pixelPerfect of [true, false]) {
      const mode = `pixel-perfect ${pixelPerfect ? 'on' : 'off'}`;
      const full = scene(screen, false, pixelPerfect);
      const low = scene(screen, true, pixelPerfect);
      const want = pixelPerfect ? screen.on : screen.off;
      assert.ok(close(full.zoom, want, 1e-9), `${mode}: full zoom ${String(full.zoom)}, want ${String(want)}`);
      assert.ok(close(low.zoom, want / screen.ratio, 1e-9), `${mode}: low zoom ${String(low.zoom)}, want ${String(want / screen.ratio)}`);
      const fullView = shown(full.canvas.width, full.canvas.height, full.zoom);
      const lowView = shown(low.canvas.width, low.canvas.height, low.zoom);
      assert.ok(fullView.width >= VIEW.width - 1e-9 && fullView.height >= VIEW.height - 1e-9, `${mode}: ${JSON.stringify(fullView)}`);
      assert.ok(close(lowView.width, fullView.width, 1) && close(lowView.height, fullView.height, 1), `${mode}: low shows ${JSON.stringify(lowView)}, full ${JSON.stringify(fullView)}`);
    }
  });
}

test('Resolution changes only the sharpness, with pixel-perfect on too (#475, decision 3)', () => {
  const views = (screen: Screen | undefined): string[] =>
    [false, true].map((low) => {
      if (screen === undefined) {
        return 'missing';
      }
      const { canvas, zoom } = scene(screen, low, true);
      const view = shown(canvas.width, canvas.height, zoom);

      return `${String(Math.round(view.width))}x${String(Math.round(view.height))}`;
    });
  const byName = (name: string): Screen | undefined => SCREENS.find((s) => s.name === name);
  assert.deepEqual(views(byName('2x laptop window')), ['691x400', '691x400']);
  assert.deepEqual(views(byName('4K screen at 2x')), ['768x400', '768x400']);
  assert.deepEqual(views(byName('1.25x Windows laptop')), ['960x456', '960x456']);
  assert.deepEqual(views(byName('2x window between two zooms')), ['800x467', '800x467']);
});

test('with pixel-perfect on, the zoom is the largest whole number that shows the area', () => {
  assert.equal(viewZoom(1920, 1080, true), 3);
  assert.equal(viewZoom(1919, 1080, true), 2);
  assert.equal(viewZoom(1280, 720, true), 2);
  assert.equal(viewZoom(1279, 720, true), 1);
  assert.equal(viewZoom(640, 360, true), 1);
});

test('with pixel-perfect off, the area exactly fills the tighter side', () => {
  assert.equal(viewZoom(1600, 720, false), 2);
  assert.equal(viewZoom(1280, 900, false), 2);
  assert.equal(viewZoom(960, 540, false), 1.5);
});

test('a canvas smaller than the area zooms out to fit it, in both modes', () => {
  assert.equal(viewZoom(480, 270, true), 0.75);
  assert.equal(viewZoom(480, 270, false), 0.75);
  assert.equal(viewZoom(320, 1000, true), 0.5);
});

test('the crosshair cell is about an art pixel, in whole canvas pixels', () => {
  assert.deepEqual([0.6, 1, 1.5, 2.25, 3, 4.5].map((zoom) => crosshairCell(zoom, 1)), [1, 1, 2, 2, 3, 5]);
  assert.equal(crosshairCell(2, 1.5), 2, 'a 150% display at zoom 2');
  assert.equal(crosshairCell(8, 2), 8, 'a 2x display at zoom 8');
});

test('the crosshair keeps its size on screen at both resolutions, within a canvas pixel (#475)', () => {
  for (const screen of SCREENS) {
    for (const pixelPerfect of [true, false]) {
      const full = crosshairCell(scene(screen, false, pixelPerfect).zoom, screen.ratio) / screen.ratio;
      const low = crosshairCell(scene(screen, true, pixelPerfect).zoom, 1);
      assert.ok(close(full, low, 0.5 / screen.ratio), `${screen.name}, pixel-perfect ${String(pixelPerfect)}: ${String(full)} and ${String(low)} CSS pixels`);
      if (Number.isInteger(screen.ratio)) {
        assert.equal(full, low, `${screen.name}, pixel-perfect ${String(pixelPerfect)}: the same on a whole-number ratio`);
      }
    }
  }
});

test('world text renders at a whole resolution of at least 1', () => {
  assert.deepEqual([0.6, 1, 1.5, 2, 3.25].map(textResolution), [1, 1, 2, 2, 4]);
});

test('Auto\'s lower zoom is the lower whole zoom whose canvas comes nearest to 1080p (#601, decision 6)', () => {
  assert.deepEqual(autoLowZoom(3840, 2160), { zoom: 3, full: 6 });
  assert.deepEqual(autoLowZoom(2560, 1440), { zoom: 3, full: 4 });
  assert.deepEqual(autoLowZoom(3440, 1440), { zoom: 3, full: 4 });
  assert.deepEqual(autoLowZoom(2280, 1423), { zoom: 2, full: 3 });
  assert.deepEqual(autoLowZoom(5120, 2880), { zoom: 3, full: 8 }, '5K');
});

test('Auto has no lower zoom at 1080p or lower, or below zoom 2 (#601, decision 5)', () => {
  assert.equal(autoLowZoom(1920, 1080), undefined);
  assert.equal(autoLowZoom(1920, 912), undefined);
  assert.equal(autoLowZoom(1280, 720), undefined);
  assert.equal(autoLowZoom(4000, 700), undefined, 'very wide, at zoom 1');
});
