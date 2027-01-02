import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bossBlasts, cellHoldsHull, flashAt, hullCells, launchPiece, pieceAt, pieceCells, pieceCount, ringAt, rotateOffset, screenWave, shaderWave } from './explosions.ts';
import {
  BOSS_CHAIN_BLASTS,
  BOSS_CHAIN_S,
  BOSS_FLASH_ALPHA,
  BOSS_FLASH_RISE_S,
  PIECE_LIFE_S,
  PIECES_PER_ENEMY,
  SHOCKWAVE_ALPHA,
  SHOCKWAVE_RADIUS,
  SHOCKWAVE_S,
} from './tuning.ts';

/** Numbers in [0, 1) that repeat. */
const sequence = (...values: number[]): (() => number) => {
  let i = 0;

  return () => values[i++ % values.length] ?? 0;
};

test('a frame is cut into a grid of whole pixels that covers it once', () => {
  const cells = pieceCells(64, 50, 3, 3);
  assert.equal(cells.length, 9);
  const area = cells.reduce((sum, c) => sum + c.width * c.height, 0);
  assert.equal(area, 64 * 50);
  assert.deepEqual(cells[0], { x: 0, y: 0, width: 21, height: 16, dx: -21.5, dy: -17 });
  const middle = cells[4];
  assert.ok(middle !== undefined && Math.abs(middle.dx) < 1 && Math.abs(middle.dy) < 1, 'the middle cell sits on the center');
});

test('only a cell the hull covers enough of becomes a piece', () => {
  const width = 4;
  // The left half opaque, the right half clear.
  const alpha = Array.from({ length: 16 }, (_, i) => (i % width < 2 ? 255 : 0));
  const [left, right] = pieceCells(4, 4, 2, 1);
  assert.ok(left !== undefined && right !== undefined);
  assert.equal(cellHoldsHull(alpha, width, left), true);
  assert.equal(cellHoldsHull(alpha, width, right), false);
  assert.equal(cellHoldsHull(alpha, width, { x: 0, y: 0, width: 0, height: 0, dx: 0, dy: 0 }), false);
});

test("a hull is cut round its own pixels, not its frame's empty margin", () => {
  // A 10 x 10 frame with a 6 x 3 hull at (2, 4).
  const alpha = Array.from({ length: 100 }, (_, i) => (i % 10 >= 2 && i % 10 < 8 && Math.floor(i / 10) >= 4 && Math.floor(i / 10) < 7 ? 255 : 0));
  const cells = hullCells(alpha, 10, 10, 3, 3);
  assert.equal(cells.length, 9, 'every cell of the box is hull');
  assert.deepEqual(cells[0], { x: 2, y: 4, width: 2, height: 1, dx: -2, dy: -0.5 });
  assert.deepEqual(hullCells(new Array<number>(100).fill(0), 10, 10, 3, 3), [], 'an empty frame has no pieces');
});

test('an offset turns with the hull', () => {
  const turned = rotateOffset(10, 0, Math.PI / 2);
  assert.ok(Math.abs(turned.x) < 1e-9 && Math.abs(turned.y - 10) < 1e-9);
});

test('a piece starts where its cell is, flies out with the ship, slows, and fades within its life', () => {
  const hull = { x: 100, y: 50, vx: 200, vy: 0, rotation: 0 };
  const piece = launchPiece(hull, { dx: 10, dy: 0 }, sequence(0.5));
  assert.equal(piece.x, 110);
  assert.equal(piece.y, 50);
  assert.ok(piece.vx > 200, 'it keeps the ship velocity and adds its own, outward');

  const start = pieceAt(piece, 0);
  const half = pieceAt(piece, PIECE_LIFE_S / 2);
  const late = pieceAt(piece, PIECE_LIFE_S * 0.99);
  assert.ok(start !== undefined && half !== undefined && late !== undefined);
  assert.equal(start.alpha, 1);
  assert.ok(late.alpha < 0.1, 'it has faded by the end');
  assert.ok(half.x - start.x > late.x - half.x, 'it slows down');
  assert.equal(pieceAt(piece, PIECE_LIFE_S), undefined);
});

test('a piece from the very center leaves in some direction', () => {
  const piece = launchPiece({ x: 0, y: 0, vx: 0, vy: 0, rotation: 0 }, { dx: 0, dy: 0 }, sequence(0.25, 0.5));
  assert.ok(Math.hypot(piece.vx, piece.vy) > 0);
});

test('the shockwave grows to its radius, and its ring and bend fade as it does', () => {
  const start = ringAt(0);
  const mid = ringAt(SHOCKWAVE_S / 2);
  assert.ok(start !== undefined && mid !== undefined);
  assert.deepEqual(start, { radius: 0, alpha: SHOCKWAVE_ALPHA, bend: start.bend });
  assert.ok(mid.radius > SHOCKWAVE_RADIUS / 2, 'it starts fast');
  assert.ok(mid.alpha < start.alpha && mid.bend < start.bend);
  assert.equal(ringAt(SHOCKWAVE_S), undefined);
});

test('a small enemy throws a few of its pieces, and a large ship all of them', () => {
  assert.equal(pieceCount(false, PIECES_PER_ENEMY + 5), PIECES_PER_ENEMY);
  assert.equal(pieceCount(false, 2), 2);
  assert.equal(pieceCount(false, 0), 0);
  assert.equal(pieceCount(true, PIECES_PER_ENEMY + 5), PIECES_PER_ENEMY + 5);
});

test("a wave is placed on the camera's view, in its pixels", () => {
  const ring = { radius: 40, bend: 3 };
  assert.deepEqual(screenWave(110, 220, ring, { x: 100, y: 200 }, 1), { x: 10, y: 20, radius: 40, bend: 3 });
  assert.deepEqual(screenWave(110, 220, ring, { x: 100, y: 200 }, 3), { x: 30, y: 60, radius: 120, bend: 9 });
  assert.deepEqual(screenWave(90, 200, ring, { x: 100, y: 200 }, 2), { x: -20, y: 0, radius: 80, bend: 6 });
});

test("a wave goes to the bend's shader in its input's pixels, with y up", () => {
  const wave = { x: 10, y: 20, radius: 40, bend: 3 };
  assert.deepEqual(shaderWave(wave, 720, 1), [10, 700, 40, 3]);
  assert.deepEqual(shaderWave(wave, 1440, 2), [20, 1400, 80, 6]);
  assert.deepEqual(shaderWave({ ...wave, y: 0 }, 720, 1), [10, 720, 40, 3]);
});

test('the flash rises once and fades once, never back up, and never past its alpha (#604, decision 7)', () => {
  const samples = Array.from({ length: 200 }, (_, i) => flashAt(i / 200));
  const peak = samples.indexOf(Math.max(...samples));
  assert.ok(Math.max(...samples) <= BOSS_FLASH_ALPHA);
  samples.forEach((a, i) => {
    const before = samples[i - 1];
    if (before !== undefined) {
      assert.ok(i <= peak ? a >= before : a <= before, `no flicker at ${String(i)}`);
    }
  });
  assert.equal(flashAt(-0.1), 0);
  assert.ok(flashAt(BOSS_FLASH_RISE_S) > 0);
  assert.equal(flashAt(10), 0);
});

test("a boss's small explosions run over its hull, in order, within the chain", () => {
  const blasts = bossBlasts(40, sequence(0.1, 0.9, 0.5, 0.3));
  assert.equal(blasts.length, BOSS_CHAIN_BLASTS);
  blasts.forEach((b, i) => {
    assert.ok(b.at >= 0 && b.at < BOSS_CHAIN_S);
    assert.ok(Math.hypot(b.dx, b.dy) <= 40);
    const before = blasts[i - 1];
    assert.ok(before === undefined || before.at <= b.at);
  });
});
