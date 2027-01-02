import assert from 'node:assert/strict';
import { test } from 'node:test';

import { derelictLabel, guardsGone, heldLabel, holders, rescueNotice, savedBeside, shipThanks } from './derelict.ts';
import { DERELICT_HOLD_RADIUS, MAX_RESPAWN_CHARGES, REVIVE_RADIUS } from '../sim/rules.gen.ts';
import { noticeAt, startNotice } from '../sim/hud.ts';
import { NOTICE_MS, RESCUE_NOTICE_MS } from '../sim/tuning.ts';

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

test('a rescue names who did it, and the saved ship says thanks on a line of its own (#656)', () => {
  assert.equal(rescueNotice('Sanne', 600).text, 'Sanne rescued a ship\n"I was only parked here."');
});

test('a rescue that earned this player a respawn charge says so, with how many of the most they hold (#433)', () => {
  assert.equal(rescueNotice('Sanne', 601, 1).text, `Sanne rescued a ship · respawn\u00a0charge\u00a01\u00a0of\u00a0${String(MAX_RESPAWN_CHARGES)}\n"Is the war still on? Oh."`);
  assert.equal(rescueNotice('Mo', 605, 3).text, 'Mo rescued a ship · respawn\u00a0charge\u00a03\u00a0of\u00a03\n"Finally. I ate the last snack on Tuesday."');
});

test("a rescue's notice stays longer than the others, to read the thanks too (#656)", () => {
  const notice = startNotice(rescueNotice('Sanne', 600), 1000);
  assert.ok(noticeAt(notice, 1000 + NOTICE_MS + 1000) !== undefined);
  assert.equal(notice.untilMs, 1000 + RESCUE_NOTICE_MS);
});

test("the thanks follow from the rescue's tick, so everyone reads the same one, and each can come (#656)", () => {
  assert.deepEqual([600, 601, 602, 603, 604, 605].map(shipThanks), [
    'I was only parked here.',
    'Is the war still on? Oh.',
    'I told them to turn left.',
    'Tell nobody I ran out of fuel.',
    'I had it under control.',
    'Finally. I ate the last snack on Tuesday.',
  ]);
  assert.equal(shipThanks(606), shipThanks(600));
});

test('a saved ship counts for the rescue hint only with the player\'s ship up and next to it (#606, decision 34)', () => {
  const ship = { x: 500, y: -200 };
  assert.ok(savedBeside(ship, false, { x: 500 + REVIVE_RADIUS, y: -200 }));
  assert.ok(!savedBeside(ship, false, { x: 501 + REVIVE_RADIUS, y: -200 }), 'a squadmate saved it farther away');
  assert.ok(!savedBeside(ship, true, { x: 500, y: -200 }), 'down next to it');
  assert.ok(!savedBeside(ship, false, undefined), 'a ship this page does not know');
});
