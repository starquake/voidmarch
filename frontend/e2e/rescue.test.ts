import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SPOT, rescueStep } from './rescue.ts';

const atSpot = { id: 2, x: SPOT.x, y: SPOT.y, rescue: 0.7, held: false };
const elsewhere = { id: 1, x: -280, y: -1450, rescue: 0, held: true };

test('a derelict at the spot, with the ship up, is flown to', () => {
  assert.deepEqual(rescueStep({ rescues: 0, downed: false, derelicts: [elsewhere, atSpot] }), {
    kind: 'fly',
    derelict: atSpot,
  });
});

test('the spot empty with the ship up waits for its next derelict, rather than for a respawn', () => {
  assert.deepEqual(rescueStep({ rescues: 0, downed: false, derelicts: [elsewhere] }), { kind: 'wait' });
});

test('a ship down ends the try, derelict or not', () => {
  assert.deepEqual(rescueStep({ rescues: 0, downed: true, derelicts: [atSpot] }), { kind: 'down' });
  assert.deepEqual(rescueStep({ rescues: 0, downed: true, derelicts: [] }), { kind: 'down' });
});

test('a rescue counted ends it, even with the ship down since', () => {
  assert.deepEqual(rescueStep({ rescues: 1, downed: true, derelicts: [] }), { kind: 'rescued' });
});

test('a rescue counted ends it, though the spot already has its next derelict', () => {
  const next = { ...atSpot, id: 3, rescue: 0 };
  assert.deepEqual(rescueStep({ rescues: 1, downed: false, derelicts: [elsewhere, next] }), { kind: 'rescued' });
});
