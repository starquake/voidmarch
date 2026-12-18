import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deviceSize, renderRatio } from '../display.ts';
import { crosshairCell, textResolution, viewZoom } from './zoom.ts';

const VIEW = { width: 640, height: 360 };

interface Screen {
  name: string;
  css: { width: number; height: number };
  ratio: number;
  /** The zoom with pixel-perfect on and off, at full resolution and at low. */
  full: { on: number; off: number };
  low: { on: number; off: number };
}

const SCREENS: Screen[] = [
  { name: '1080p desktop', css: { width: 1920, height: 1080 }, ratio: 1, full: { on: 3, off: 3 }, low: { on: 3, off: 3 } },
  { name: '1440p desktop', css: { width: 2560, height: 1440 }, ratio: 1, full: { on: 4, off: 4 }, low: { on: 4, off: 4 } },
  { name: '16:10 Retina', css: { width: 1440, height: 900 }, ratio: 2, full: { on: 4, off: 4.5 }, low: { on: 2, off: 2.25 } },
  { name: 'ultrawide', css: { width: 3440, height: 1440 }, ratio: 1, full: { on: 4, off: 4 }, low: { on: 4, off: 4 } },
  { name: 'phone, landscape', css: { width: 844, height: 390 }, ratio: 3, full: { on: 3, off: 1170 / 360 }, low: { on: 1, off: 390 / 360 } },
  { name: 'phone, portrait', css: { width: 390, height: 844 }, ratio: 3, full: { on: 1, off: 1170 / 640 }, low: { on: 390 / 640, off: 390 / 640 } },
];

/** The world pixels a canvas of width by height shows at zoom. */
function shown(width: number, height: number, zoom: number): { width: number; height: number } {
  return { width: width / zoom, height: height / zoom };
}

for (const screen of SCREENS) {
  for (const resolution of ['full', 'low'] as const) {
    test(`a ${screen.name} at ${resolution} resolution shows the whole 640x360 area (#475)`, () => {
      const canvas = deviceSize(screen.css.width, screen.css.height, renderRatio(screen.ratio, resolution === 'low'));
      for (const pixelPerfect of [true, false]) {
        const zoom = viewZoom(canvas.width, canvas.height, pixelPerfect);
        assert.ok(Math.abs(zoom - screen[resolution][pixelPerfect ? 'on' : 'off']) < 1e-9, `pixel-perfect ${String(pixelPerfect)}: zoom ${String(zoom)}`);
        const view = shown(canvas.width, canvas.height, zoom);
        assert.ok(view.width >= VIEW.width - 1e-9 && view.height >= VIEW.height - 1e-9, `pixel-perfect ${String(pixelPerfect)}: ${JSON.stringify(view)}`);
      }
    });
  }
}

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

test('the crosshair keeps its size on screen at both resolutions (#475)', () => {
  for (const screen of SCREENS) {
    const full = deviceSize(screen.css.width, screen.css.height, screen.ratio);
    const low = deviceSize(screen.css.width, screen.css.height, 1);
    for (const pixelPerfect of [true, false]) {
      const fullZoom = viewZoom(full.width, full.height, pixelPerfect);
      const lowZoom = viewZoom(low.width, low.height, pixelPerfect);
      if (pixelPerfect && Math.round(fullZoom / screen.ratio) !== Math.round(lowZoom)) {
        continue; // the art itself is drawn at another size there
      }
      assert.equal(crosshairCell(fullZoom, screen.ratio) / screen.ratio, crosshairCell(lowZoom, 1), `${screen.name}, pixel-perfect ${String(pixelPerfect)}`);
    }
  }
});

test('world text renders at a whole resolution of at least 1', () => {
  assert.deepEqual([0.6, 1, 1.5, 2, 3.25].map(textResolution), [1, 1, 2, 2, 4]);
});
