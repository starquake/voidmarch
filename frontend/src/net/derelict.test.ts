import assert from 'node:assert/strict';
import { test } from 'node:test';

import { derelictLabel, guardsGone, heldLabel, holders, rescueNotice, savedBeside } from './derelict.ts';
import { DERELICT_HOLD_RADIUS, MAX_RESPAWN_CHARGES, REVIVE_RADIUS } from '../sim/rules.gen.ts';

test('a ship that needs help counts down the time it has left, in simple English (#606, decision 7)', () => {
  assert.equal(derelictLabel(2400, 0, 20), 'SHIP NEEDS HELP 2:00');
  assert.equal(derelictLabel(2400, 360, 20), 'SHIP NEEDS HELP 1:42');
  assert.equal(derelictLabel(2400, 2399, 20), 'SHIP NEEDS HELP 0:01');
  assert.equal(derelictLabel(2400, 2500, 20), 'SHIP NEEDS HELP 0:00');
});

test('a guarded ship names how many guards hold it, counting only the enemies near enough', () => {
  const enemies = [
    { x: 100, y: 0 },
    { x: 0, y: DERELICT_HOLD_RADIUS - 1 },
    { x: DERELICT_HOLD_RADIUS + 1, y: 0 },
  ];
  assert.equal(holders(0, 0, enemies), 2);
  assert.equal(heldLabel(holders(0, 0, enemies)), 'SHIP NEEDS HELP · 2 GUARDS');
  assert.equal(heldLabel(1), 'SHIP NEEDS HELP · 1 GUARD');
  assert.equal(heldLabel(0), 'SHIP NEEDS HELP · GUARDED', 'guards this page does not see');
});

test('"The guards are gone" comes when a held ship is freed, not when a new one shows up still held (#114, #606)', () => {
  assert.equal(guardsGone(true, false), true);
  assert.equal(guardsGone(undefined, true), false, 'a new ship, held');
  assert.equal(guardsGone(undefined, false), false, 'a ship that comes free, or one first seen after a reconnect');
  assert.equal(guardsGone(true, true), false);
  assert.equal(guardsGone(false, false), false);
});

test('a rescue names who did it', () => {
  assert.equal(rescueNotice('Sanne'), 'Sanne rescued a ship');
});

test('a rescue that earned this player a respawn charge says so, with how many of the most they hold (#433)', () => {
  assert.equal(rescueNotice('Sanne', 1), `Sanne rescued a ship · respawn charge 1 of ${String(MAX_RESPAWN_CHARGES)}`);
  assert.equal(rescueNotice('Mo', 3), 'Mo rescued a ship · respawn charge 3 of 3');
});

test('a saved ship counts for the rescue hint only with the player\'s ship up and next to it (#606, decision 34)', () => {
  const ship = { x: 500, y: -200 };
  assert.ok(savedBeside(ship, false, { x: 500 + REVIVE_RADIUS, y: -200 }));
  assert.ok(!savedBeside(ship, false, { x: 501 + REVIVE_RADIUS, y: -200 }), 'a squadmate saved it farther away');
  assert.ok(!savedBeside(ship, true, { x: 500, y: -200 }), 'down next to it');
  assert.ok(!savedBeside(ship, false, undefined), 'a ship this page does not know');
});
