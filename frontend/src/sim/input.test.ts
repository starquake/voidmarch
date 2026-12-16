import assert from 'node:assert/strict';
import { test } from 'node:test';

import { moveCrosshair, rescalePoint, toCommand, type InputSnapshot } from './input.ts';

const idle: InputSnapshot = {
  up: false,
  down: false,
  left: false,
  right: false,
  pointerX: 5,
  pointerY: 6,
  fire: false,
};

test('no keys means no movement', () => {
  const cmd = toCommand(idle);
  assert.equal(cmd.moveX, 0);
  assert.equal(cmd.moveY, 0);
});

test('W moves up and D moves right', () => {
  assert.deepEqual([toCommand({ ...idle, up: true }).moveX, toCommand({ ...idle, up: true }).moveY], [0, -1]);
  assert.deepEqual([toCommand({ ...idle, right: true }).moveX, toCommand({ ...idle, right: true }).moveY], [1, 0]);
});

test('diagonals are no faster than straight lines', () => {
  const cmd = toCommand({ ...idle, down: true, left: true });
  assert.ok(Math.abs(Math.hypot(cmd.moveX, cmd.moveY) - 1) < 1e-9);
  assert.ok(cmd.moveX < 0 && cmd.moveY > 0);
});

test('opposite keys cancel out', () => {
  const cmd = toCommand({ ...idle, left: true, right: true });
  assert.equal(cmd.moveX, 0);
});

test('the pointer and fire button pass through', () => {
  const cmd = toCommand({ ...idle, fire: true });
  assert.deepEqual([cmd.aimX, cmd.aimY, cmd.fire], [5, 6, true]);
});

test('an analog stick moves as far as it is pushed, at most full speed', () => {
  const idle = { up: false, down: false, left: false, right: false, pointerX: 0, pointerY: 0, fire: false };
  assert.deepEqual(toCommand({ ...idle, up: true, moveX: 0.3, moveY: 0.4 }), { moveX: 0.3, moveY: 0.4, aimX: 0, aimY: 0, fire: false });
  const full = toCommand({ ...idle, moveX: 3, moveY: 4 });
  assert.deepEqual([full.moveX, full.moveY], [0.6, 0.8]);
});

test('the crosshair moves as far as the mouse, in game pixels', () => {
  assert.deepEqual(moveCrosshair({ x: 100, y: 50 }, 10, -4, 2, 800, 600), { x: 120, y: 42 });
});

test('a resized view keeps the crosshair at the same place on the screen, as fullscreen does (#408)', () => {
  assert.deepEqual(rescalePoint({ x: 640, y: 360 }, 1280, 720, 1366, 768), { x: 683, y: 384 });
  assert.deepEqual(rescalePoint({ x: 10, y: 20 }, 800, 600, 800, 600), { x: 10, y: 20 });
  assert.deepEqual(rescalePoint({ x: 10, y: 20 }, 0, 600, 800, 600), { x: 10, y: 20 }, 'a view with no size yet changes nothing');
});

test('the crosshair starts where it is and stays put when the mouse holds still', () => {
  assert.deepEqual(moveCrosshair({ x: 100, y: 50 }, 0, 0, 1.5, 800, 600), { x: 100, y: 50 });
});

test('the crosshair stays inside the view', () => {
  assert.deepEqual(moveCrosshair({ x: 790, y: 5 }, 50, -50, 1, 800, 600), { x: 799, y: 0 });
  assert.deepEqual(moveCrosshair({ x: 5, y: 590 }, -50, 50, 1, 800, 600), { x: 0, y: 599 });
});

test('the crosshair keeps to the corner of an empty view', () => {
  assert.deepEqual(moveCrosshair({ x: 5, y: 5 }, 3, 3, 1, 0, 0), { x: 0, y: 0 });
});
