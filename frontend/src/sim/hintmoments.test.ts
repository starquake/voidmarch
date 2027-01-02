import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NO_HINT_MEMO, gunMoment, hintMoments, type HintFrame, type HintMemo } from './hintmoments.ts';
import { MAP_HINT_AFTER_MS } from './tuning.ts';

/** A frame at home with nothing going on. */
const QUIET: HintFrame = {
  playMs: 0,
  mapOpen: false,
  pickupOnScreen: false,
  partsCollected: 0,
  hullHitsPastShield: 0,
  downedOnScreen: false,
  nearDowned: false,
  helpOnScreen: false,
  nearFreeShip: false,
  chargesEarned: 0,
  respawnsBeside: 0,
  zapping: false,
  missionArrow: false,
  attackShown: false,
  here: 'D4',
  mission: 'C3',
  cleared: new Set(),
  enemiesDestroyed: 0,
};

const moments = (frame: Partial<HintFrame>, memo: HintMemo = NO_HINT_MEMO) => hintMoments({ ...QUIET, ...frame }, memo);

test('a quiet frame has no moment', () => {
  assert.deepEqual(moments({}), { due: [], done: [], memo: NO_HINT_MEMO });
});

test('the gold arrow hint is due while the arrow shows, and done in the mission\'s sector, where clearing it is due', () => {
  assert.deepEqual(moments({ missionArrow: true }).due, ['arrow']);
  const there = moments({ here: 'C3' });
  assert.deepEqual([there.due, there.done], [['clear'], ['arrow']]);
  assert.deepEqual(moments({ here: 'C3', cleared: new Set(['C3']) }).due, [], 'nothing to clear in a cleared sector');
  assert.deepEqual(moments({ mission: undefined }).due, []);
});

test('the gold arrow hint waits while an attack runs that the player was told of, and comes after it (#606, decision 32)', () => {
  assert.deepEqual(moments({ missionArrow: true, attackShown: true }).due, []);
  assert.deepEqual(moments({ missionArrow: true, attackShown: true, here: 'E4' }).due, [], 'in the attacked sector too, where no red arrow shows');
  assert.deepEqual(moments({ missionArrow: true }).due, ['arrow'], 'the attack is over, and the gold arrow still shows');
  assert.deepEqual(moments({ here: 'C3', attackShown: true }).done, ['arrow'], 'the mission reached during an attack does it all the same');
});

test('leaving the mission\'s sector after destroying enemies there brings the come-back hint, unless it got cleared', () => {
  const away = moments({ here: 'D4', enemiesDestroyed: 4 });
  assert.equal(away.memo.kills, 4, 'kills elsewhere count until the ship arrives');
  const arrived = moments({ here: 'C3', enemiesDestroyed: 4 }, away.memo);
  assert.equal(arrived.memo.shotIn, undefined, 'no kills there yet');
  const shot = moments({ here: 'C3', enemiesDestroyed: 5 }, arrived.memo);
  assert.equal(shot.memo.shotIn, 'C3');
  const stays = moments({ here: 'C3', enemiesDestroyed: 5 }, shot.memo);
  assert.equal(stays.memo.shotIn, 'C3', 'remembered while the ship stays');
  const left = moments({ here: 'D4', enemiesDestroyed: 5 }, stays.memo);
  assert.ok(left.due.includes('comeBack'));
  assert.deepEqual(left.memo, { ...NO_HINT_MEMO, kills: 5 });
  assert.ok(!moments({ here: 'D4', enemiesDestroyed: 5, cleared: new Set(['C3']) }, stays.memo).due.includes('comeBack'), 'cleared: nothing to come back for');
  assert.ok(!moments({ here: 'D4' }, { ...NO_HINT_MEMO, kills: 0 }).due.includes('comeBack'), 'no kills there, no hint');
});

test('the map hint is due after MAP_HINT_AFTER_MS of play, and done with the map open', () => {
  assert.deepEqual(moments({ playMs: MAP_HINT_AFTER_MS - 1 }).due, []);
  assert.deepEqual(moments({ playMs: MAP_HINT_AFTER_MS }).due, ['map']);
  assert.deepEqual(moments({ mapOpen: true }).done, ['map']);
});

test('a part on screen brings its hint, and taking one does it', () => {
  assert.deepEqual(moments({ pickupOnScreen: true }).due, ['pickup']);
  const took = moments({ partsCollected: 1 });
  assert.deepEqual(took.done, ['pickup']);
  assert.equal(took.memo.collected, 1);
  assert.deepEqual(moments({ partsCollected: 1 }, took.memo).done, [], 'only once per part');
});

test('a hit past the shield brings the front shield hint, once per hit', () => {
  const hit = moments({ hullHitsPastShield: 1 });
  assert.deepEqual(hit.due, ['frontShield']);
  assert.deepEqual(moments({ hullHitsPastShield: 1 }, hit.memo).due, []);
});

test('a downed friend on screen brings the revive hint, and coming near does it', () => {
  const seen = moments({ downedOnScreen: true });
  assert.deepEqual([seen.due, seen.done], [['revive'], []], 'on screen only: not done yet');
  assert.deepEqual(moments({ downedOnScreen: true, nearDowned: true }).done, ['revive']);
});

test('a ship that needs help on screen brings the rescue hint, guarded or not, and coming near a free one does it (#606, decision 12)', () => {
  const seen = moments({ helpOnScreen: true });
  assert.deepEqual([seen.due, seen.done], [['rescue'], []], 'on screen only: not done yet');
  assert.deepEqual(moments({ helpOnScreen: true, nearFreeShip: true }).done, ['rescue']);
});

test('a respawn charge earned brings the respawn hint, and a respawn beside a friend does it', () => {
  const earned = moments({ chargesEarned: 1 });
  assert.deepEqual(earned.due, ['respawn']);
  assert.equal(earned.memo.charges, 1);
  assert.deepEqual(moments({ chargesEarned: 1 }, earned.memo).due, []);
  assert.deepEqual(moments({ respawnsBeside: 1 }).done, ['respawn']);
});

test('the force field brings its hint while it zaps the ship', () => {
  assert.deepEqual(moments({ zapping: true }).due, ['forceField']);
});

test('the gun hint\'s moment is the fire button held with the Big Space Gun, the ship up (#606, decision 20)', () => {
  const held = { fireHeld: true, downed: false, weapon: 'bigSpaceGun', shots: 0 };
  assert.deepEqual(gunMoment(held, 0), { due: true, done: false });
  assert.deepEqual(gunMoment({ ...held, fireHeld: false }, 0), { due: false, done: false });
  assert.deepEqual(gunMoment({ ...held, downed: true }, 0), { due: false, done: false });
  assert.deepEqual(gunMoment({ ...held, weapon: 'autoCannon' }, 0), { due: false, done: false });
});

test('the gun hint goes at the first shot of the Big Space Gun, not after its 20 s (#606, after the test of #611)', () => {
  const shot = { fireHeld: false, downed: false, weapon: 'bigSpaceGun', shots: 1 };
  assert.deepEqual(gunMoment(shot, 0), { due: false, done: true });
  assert.deepEqual(gunMoment(shot, 1), { due: false, done: false }, 'no shot this frame');
  assert.deepEqual(gunMoment({ ...shot, weapon: 'autoCannon' }, 0), { due: false, done: false }, 'another weapon\'s shot');
});
