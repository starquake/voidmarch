import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cornerOffset, defaultLook, lookToRetry, panelDrop, strongLineDepth, strongLineFloor, topMiddleOffset, withGlow, drawnAt, glassFor, glassInset, offGlass, topRowInset, isScreenLook, lineDepth, linePeriod, lineSwing, maskSwing, seenAt, shownLight, SCREEN_LOOKS, type CanvasPoint } from './crt.ts';
import { CRT_BEZEL, CRT_BOW, CRT_LINE_DEPTH, CRT_LINE_DEPTH_OFF_GRID, CRT_MASK_DEPTH, CRT_STRONG_FLOOR, CRT_STRONG_GAP, MISSION_ARROW_MARGIN_PX, MISSION_ARROW_SIZE_PX, TOUCH_BUTTON_PX, TOUCH_EDGE_PX, TOUCH_SMALL_SHARE } from './tuning.ts';

/** Screens from 4:3 to 32:9, a phone both ways up, and an odd size. */
const SCREENS: readonly (readonly [number, number])[] = [
  [1280, 720],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [844, 390],
  [390, 844],
  [1367, 777],
];

const at = (x: number, y: number): CanvasPoint => ({ x, y });

test('the looks are the tube, scanlines and off, and a saved one is read strictly', () => {
  assert.deepEqual([...SCREEN_LOOKS], ['crt', 'scanlines', 'off']);
  assert.ok(SCREEN_LOOKS.every(isScreenLook));
  for (const bad of ['CRT', '', undefined, null, 1, true]) {
    assert.equal(isScreenLook(bad), false, String(bad));
  }
});

test('a browser starts with the tube, or plain where WebGL draws in software (#234)', () => {
  assert.equal(defaultLook(false), 'crt');
  assert.equal(defaultLook(true), 'off');
});

test('a flat screen draws every point where it is seen, exactly', () => {
  for (const look of ['scanlines', 'off'] as const) {
    const glass = glassFor(look, 1367, 777);
    assert.equal(glass.curved, false);
    assert.equal(glassInset(glass), 0);
    for (const [x, y] of [[0, 0], [0.1, 776.9], [683.5, 388.5], [1367, 777], [-5, 900]] as const) {
      assert.deepEqual(drawnAt(glass, x, y, at(0, 0)), { x, y });
      assert.deepEqual(seenAt(glass, x, y, at(0, 0)), { x, y });
    }
  }
});

test('the middle of the glass stays where it is', () => {
  for (const [width, height] of SCREENS) {
    const glass = glassFor('crt', width, height);
    const drawn = drawnAt(glass, width / 2, height / 2, at(0, 0));
    assert.ok(Math.abs(drawn.x - width / 2) < 1e-9 && Math.abs(drawn.y - height / 2) < 1e-9, `${String(width)}x${String(height)}`);
  }
});

test('seen and drawn undo each other all over the screen, corners included', () => {
  for (const [width, height] of SCREENS) {
    const glass = glassFor('crt', width, height);
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const x = (width * i) / 20;
        const y = (height * j) / 20;
        const drawn = drawnAt(glass, x, y, at(0, 0));
        assert.ok(Number.isFinite(drawn.x) && Number.isFinite(drawn.y));
        const seen = seenAt(glass, drawn.x, drawn.y, at(0, 0));
        assert.ok(Math.hypot(seen.x - x, seen.y - y) < 1e-6, `${String(width)}x${String(height)} at ${String(x)},${String(y)}: ${String(seen.x)},${String(seen.y)}`);
        const back = seenAt(glass, x, y, at(0, 0));
        const again = drawnAt(glass, back.x, back.y, at(0, 0));
        assert.ok(Math.hypot(again.x - x, again.y - y) < 1e-6, `${String(width)}x${String(height)} drawn at ${String(x)},${String(y)}`);
      }
    }
  }
});

test('the whole picture is on the glass: its corners and edges are seen inside the screen, behind a bezel', () => {
  for (const [width, height] of SCREENS) {
    const glass = glassFor('crt', width, height);
    const bezel = CRT_BEZEL * glass.unit;
    const corner = seenAt(glass, 0, 0, at(0, 0));
    const inset = glassInset(glass);
    assert.ok(corner.x > bezel && corner.y > bezel, 'the corner bows in past the bezel');
    assert.ok(corner.x <= inset && corner.y <= inset, 'and the HUD\'s inset clears it');
    const left = seenAt(glass, 0, height / 2, at(0, 0));
    const top = seenAt(glass, width / 2, 0, at(0, 0));
    assert.ok(Math.abs(left.x - bezel) < 1e-6 && Math.abs(top.y - bezel) < 1e-6, `${String(width)}x${String(height)}: the bezel is as wide at the sides as at the top`);
    // The corners of the screen show the bezel, never the picture.
    const outside = drawnAt(glass, 0, 0, at(0, 0));
    assert.ok(outside.x < 0 && outside.y < 0);
  }
});

test('a wide screen bows by its height, not its width, and stays flat across its middle (#600)', () => {
  const bowOf = (width: number, height: number): number => {
    const glass = glassFor('crt', width, height);

    return seenAt(glass, 0, 0, at(0, 0)).x - seenAt(glass, 0, height / 2, at(0, 0)).x;
  };
  const normal = bowOf(1920, 1080);
  assert.ok(Math.abs(normal / (CRT_BOW * 540) - 1) < 0.1, 'the bow is about its share of half the height');
  // The bezel's shrink is a little less on a wider screen, so the bows differ by a fraction of a pixel.
  assert.ok(Math.abs(bowOf(2560, 1080) - normal) < 0.25);
  assert.ok(Math.abs(bowOf(3840, 1080) - normal) < 0.25);
  // In portrait the short side is the width.
  const tall = glassFor('crt', 1080, 1920);
  assert.ok(Math.abs(seenAt(tall, 0, 0, at(0, 0)).y - seenAt(tall, 540, 0, at(0, 0)).y - normal) < 0.01);

  // Across the middle of a 32:9 screen the top edge is straight, and a point moves only by the bezel's shrink.
  const wide = glassFor('crt', 3840, 1080);
  const edge = seenAt(wide, 1920, 0, at(0, 0)).y;
  for (const x of [960, 1400, 1920, 2440, 2880]) {
    assert.ok(Math.abs(seenAt(wide, x, 0, at(0, 0)).y - edge) < 1e-9, `the top edge at ${String(x)}`);
  }
  assert.ok(seenAt(wide, 200, 0, at(0, 0)).y > edge + 1, 'and bends near the side');
});

test('the points are written into the object given, so aiming makes none', () => {
  const glass = glassFor('crt', 1280, 720);
  const out = at(0, 0);
  assert.equal(drawnAt(glass, 100, 100, out), out);
  assert.equal(seenAt(glass, 100, 100, out), out);
});

test('a canvas with no size still gives a glass', () => {
  const glass = glassFor('crt', 0, 0);
  const p = drawnAt(glass, 0, 0, at(0, 0));
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
});

test('scanlines and the mask keep the light of the picture: dark, mid gray and bright, at every period (#600)', () => {
  // Linear light: a dark background, a mid gray, bright, and full.
  for (const light of [0.004, 0.03, 0.2, 0.5, 0.8, 0.95, 1]) {
    for (const [linePx, depth] of [2, 3, 4, 5, 6].flatMap((px) => [[px, CRT_LINE_DEPTH], [px, lineDepth(px + 0.4)]] as const)) {
      for (const maskPx of [3, 6]) {
        let sum = 0;
        let peak = 0;
        let count = 0;
        // A block that holds whole periods of both, summed over the three channels.
        for (let row = 0; row < linePx; row++) {
          for (let column = 0; column < maskPx; column++) {
            for (const phase of [0, 1 / 3, 2 / 3]) {
              const shown = shownLight(light, depth, row, linePx, column, maskPx, phase);
              peak = Math.max(peak, shown);
              // The screen can't show more than full light.
              sum += Math.min(1, shown);
              count++;
            }
          }
        }
        const where = `light ${String(light)}, lines of ${String(linePx)}, mask of ${String(maskPx)}`;
        assert.ok(Math.abs(sum / count / light - 1) < 0.02, `${where}: mean ${String(sum / count)}`);
        assert.ok(peak <= 1 + 1e-9, `${where}: no channel passes full light, so highlights keep their color`);
      }
    }
  }
});

test('a dim line swings at full depth, and a bright one less, until the lines join', () => {
  const D = CRT_LINE_DEPTH;
  assert.equal(lineSwing(0, D), D);
  assert.equal(lineSwing(0.2, D), D);
  assert.equal(maskSwing(0.2), CRT_MASK_DEPTH);
  assert.ok(lineSwing(0.9, D) < lineSwing(0.75, D) && lineSwing(0.75, D) < D);
  assert.equal(lineSwing(1, D), 0);
  assert.equal(maskSwing(1), 0);
  // A dim line's gap is clearly darker than its middle.
  assert.ok(shownLight(0.1, D, 1, 2, 0, 3, 0.25) < 0.6 * shownLight(0.1, D, 0, 2, 0, 3, 0.25));
});

test('there is one scanline for each row of art, and the lines are faint where that can\'t be', () => {
  assert.deepEqual([1, 1.8, 2, 2.4, 3, 4, 5].map(linePeriod), [2, 2, 2, 2, 3, 4, 5]);
  for (const zoom of [2, 3, 4, 6]) {
    assert.equal(lineDepth(zoom), CRT_LINE_DEPTH, `zoom ${String(zoom)}`);
  }
  for (const zoom of [0.5, 1, 1.5, 2.4, 3.5]) {
    assert.equal(lineDepth(zoom), CRT_LINE_DEPTH * CRT_LINE_DEPTH_OFF_GRID, `zoom ${String(zoom)}`);
  }
});

test('the HUD\'s corner items sit on the glass, inside its round corners, and move in no further than they need (#600)', () => {
  // The margins of the key hint, the gauge and the top row, and the mission arrow's with its size taken off, at a pixel ratio of 1.
  const [hint, gauge, row, arrow] = [8, 12, TOUCH_EDGE_PX, MISSION_ARROW_MARGIN_PX - MISSION_ARROW_SIZE_PX];
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
    [2560, 1080],
    [3840, 1080],
  ] as const) {
    const glass = glassFor('crt', width, height);
    const inset = glassInset(glass);
    const size = `${String(width)}x${String(height)}`;
    const hintAt = cornerOffset(glass, hint);
    assert.ok(offGlass(glass, width - hintAt, height - hintAt) < 0, `${size}: the key hint's corner is on the glass`);
    const gaugeAt = cornerOffset(glass, gauge);
    assert.ok(offGlass(glass, gaugeAt, height - gaugeAt) < 0, `${size}: the gauge's corner is on the glass`);
    assert.ok(offGlass(glass, row + inset, row + topRowInset(glass, row + inset, row)) < 0, `${size}: the top row's corner is on the glass`);
    // The boss bar: its name's top, across its width of 30% of the screen; 8 is BOSS_BAR_TOP_PX.
    for (const x of [0.35, 0.5, 0.65]) {
      assert.ok(offGlass(glass, width * x, topMiddleOffset(glass, 8)) < 0, `${size}: the boss bar is on the glass`);
    }
    assert.ok(offGlass(glass, width / 2, 8) > 0, `${size}: where its flat place is on the bezel`);
    // The panel under the top row starts 96 pixels down; the row is a small button high.
    const rowBottom = row + topRowInset(glass, row + inset, row) + TOUCH_BUTTON_PX * TOUCH_SMALL_SHARE;
    assert.ok(96 + panelDrop(glass, rowBottom, 96, 12) >= rowBottom + 12, `${size}: the panel keeps clear of the lowered top row`);
    for (const [x, y] of [
      [arrow + inset, arrow + inset],
      [width - arrow - inset, arrow + inset],
      [arrow + inset, height - arrow - inset],
      [width - arrow - inset, height - arrow - inset],
    ] as const) {
      assert.ok(offGlass(glass, x, y) < 0, `${size}: the mission arrow in a corner is on the glass`);
    }
  }
  const tall = glassFor('crt', 3840, 2160);
  assert.ok(offGlass(tall, 3840 - hint - glassInset(tall), 2160 - hint - glassInset(tall)) > 0, 'the bezel and the bow alone leave the key hint on the round corner at 4K');
  assert.ok(cornerOffset(tall, hint) > hint + glassInset(tall));
  assert.equal(topRowInset(tall, row + glassInset(tall), row), glassInset(tall), 'and the top row moves down by the whole inset there');

  const phone = glassFor('crt', 844, 390);
  assert.equal(cornerOffset(phone, 16), 16 + glassInset(phone), 'a phone\'s margin already clears its small round corner');
  assert.equal(topRowInset(phone, 16 + glassInset(phone), 16), Math.ceil(glassInset(phone) / 2), 'and its top row moves down by half the inset');

  const flat = glassFor('scanlines', 1920, 1080);
  assert.equal(cornerOffset(flat, hint), hint);
  assert.equal(topRowInset(flat, row, row), 0);
  assert.equal(topMiddleOffset(flat, 8), 8, 'the boss bar stays where it was');
  assert.equal(panelDrop(flat, 200, 96, 12), 0, 'a flat screen moves nothing');
  assert.equal(panelDrop(glassFor('crt', 1280, 720), 70, 96, 12), 0, 'and neither does a row that is clear of the panel');
  assert.ok(panelDrop(tall, 24 + glassInset(tall) + 35.2, 96, 12) > 0);
  assert.ok(offGlass(flat, 0.5, 0.5) < 0 && offGlass(flat, -1, 5) > 0, 'a flat screen is all glass');
  assert.ok(offGlass(tall, 1920, 1080) < 0 && offGlass(tall, 2, 2) > 0, 'the screen\'s own corner is bezel');
});

test('after a filter that drew black, the row tries the look from before, or its next one when that was off (#600)', () => {
  assert.equal(lookToRetry('crt', false, 'crt'), 'crt');
  assert.equal(lookToRetry('scanlines', false, 'crt'), 'scanlines');
  assert.equal(lookToRetry(undefined, false, 'scanlines'), 'crt', 'nobody picked: the renderer\'s default');
  assert.equal(lookToRetry(undefined, true, 'crt'), 'crt', 'off by default on software WebGL, so the row\'s next');
  assert.equal(lookToRetry('off', false, 'scanlines'), 'scanlines');
});

/** The mean linear light the strong look shows for a channel of this light, over a whole period of lines and mask, before the glow. */
function strongMean(light: number, zoom: number): number {
  const period = linePeriod(zoom);
  let sum = 0;
  for (let row = 0; row < period; row++) {
    for (let column = 0; column < 3; column++) {
      sum += shownLight(light, strongLineDepth(zoom), row, period, column, 3, 0, strongLineFloor(zoom));
    }
  }

  return sum / (period * 3);
}

test('the strong look\'s dim lines keep the same share of light in their darkest row at every whole zoom from 2 (#600, decision 12)', () => {
  for (const zoom of [2, 3, 4, 5, 6]) {
    const rows = Array.from({ length: zoom }, (_, row) => 1 + strongLineDepth(zoom) * Math.cos((2 * Math.PI * row) / zoom));
    assert.ok(Math.abs(Math.min(...rows) - CRT_STRONG_GAP) < 1e-9, `zoom ${String(zoom)}: the gap keeps ${String(CRT_STRONG_GAP)} of the light`);
    assert.ok(strongLineDepth(zoom) > lineDepth(zoom), 'deeper than with touch controls');
  }
  assert.ok(strongLineDepth(1) < strongLineDepth(2) / 2, 'fainter where a line can\'t be a row of art');
  assert.ok(strongLineDepth(2.5) < strongLineDepth(3) / 2);
});

test('the strong lines keep the light of all but bright things, whose peaks clip (#600, decision 12)', () => {
  for (const zoom of [2, 3, 4, 5, 6]) {
    for (const light of [0.004, 0.05, 0.2, 0.4, 0.6, 0.7]) {
      assert.ok(Math.abs(strongMean(light, zoom) / light - 1) < 0.02, `zoom ${String(zoom)}, light ${String(light)}: the mean is kept`);
    }
    const white = strongMean(1, zoom);
    assert.ok(white < 1 && white > 0.85, `zoom ${String(zoom)}: full light loses a little to the lines that stay on it, ${String(white)}`);
  }
  assert.equal(lineSwing(1, 0.65, CRT_STRONG_FLOOR), CRT_STRONG_FLOOR, 'a line never swings less than the floor');
  assert.equal(strongLineFloor(3), CRT_STRONG_FLOOR);
  assert.ok(strongLineFloor(1) < strongLineDepth(1) && strongLineFloor(1) < CRT_STRONG_FLOOR / 2, 'off the art\'s grid the floor is as much fainter as the depth, so a white star barely swings');
  assert.equal(lineSwing(1, 0.65), 0, 'and without a floor a full light doesn\'t swing, as with touch controls');
});

test('the glow is laid over like light on light: most in the dark gaps, never past full light (#600, decision 12)', () => {
  assert.ok(Math.abs(withGlow(0.3, 0, 0.6) - 0.3) < 1e-12, 'no glow changes nothing');
  assert.ok(withGlow(0.3, 0.5, 0.6) > 0.3);
  assert.ok(withGlow(0.3, 1, 0.6) > withGlow(0.3, 0.5, 0.6), 'more glow, more light');
  assert.ok(withGlow(0.1, 0.8, 0.6) - 0.1 > withGlow(0.8, 0.8, 0.6) - 0.8, 'a dark gap gains more than a bright line');
  for (const light of [0, 0.5, 1, 1.4]) {
    for (const glow of [0, 0.5, 1]) {
      assert.ok(withGlow(light, glow, 3) <= 1, 'never past full light');
    }
  }
  assert.equal(withGlow(1, 1, 0.6), 1);
});
