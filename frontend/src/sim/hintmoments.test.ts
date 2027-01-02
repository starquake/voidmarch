import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NO_HINT_MEMO, gunMoment, hintMoments, type FriendShip, type HintFrame, type HintMemo, type HintMoments, type LostShip } from './hintmoments.ts';
import { MAX_DAMAGE } from './rules.gen.ts';
import { MAP_HINT_AFTER_MS } from './tuning.ts';

/** A frame at home with nothing going on. */
const QUIET: HintFrame = {
  playMs: 0,
  mapOpen: false,
  pickupOnScreen: false,
  partsCollected: 0,
  hullHitsPastShield: 0,
  frontShield: true,
  friends: [],
  ships: [],
  shipsSaved: 0,
  respawnCharges: 0,
  chargesEarned: 0,
  squadmateOnline: false,
  respawnsBeside: 0,
  zapping: false,
  dreadnoughtAwake: false,
  missionArrow: false,
  attackShown: false,
  here: 'D4',
  mission: 'C3',
  cleared: new Set(),
  enemiesDestroyed: 0,
  choosesParts: false,
};

const moments = (frame: Partial<HintFrame>, memo: HintMemo = NO_HINT_MEMO) => hintMoments({ ...QUIET, ...frame }, memo);

/** The hints over in m, less the respawn's, which is over in every frame with no charge. */
const overIn = (m: HintMoments): string[] => m.over.filter((id) => id !== 'respawn');

test('a quiet frame has no moment', () => {
  assert.deepEqual(moments({}), { due: [], done: [], over: ['respawn'], secondStep: [], atOnce: [], memo: NO_HINT_MEMO });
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
  assert.deepEqual(left.memo, { ...NO_HINT_MEMO, kills: 5, restIn: 'C3' });
  assert.ok(!moments({ here: 'D4', enemiesDestroyed: 5, cleared: new Set(['C3']) }, stays.memo).due.includes('comeBack'), 'cleared: nothing to come back for');
  assert.ok(!moments({ here: 'D4' }, { ...NO_HINT_MEMO, kills: 0 }).due.includes('comeBack'), 'no kills there, no hint');
});

test('the come-back hint is over once squadmates cleared the sector it is about: there is no rest (#606, decision 34)', () => {
  const left = moments({ here: 'D4', enemiesDestroyed: 1 }, { ...NO_HINT_MEMO, shotIn: 'C3', kills: 1 });
  assert.deepEqual([left.due, overIn(left)], [['comeBack'], []]);
  const other = moments({ here: 'D4', enemiesDestroyed: 1, mission: 'E3', cleared: new Set(['D3']) }, left.memo);
  assert.deepEqual(overIn(other), [], 'another sector cleared');
  const cleared = moments({ here: 'D4', enemiesDestroyed: 1, mission: 'E3', cleared: new Set(['D3', 'C3']) }, other.memo);
  assert.deepEqual(overIn(cleared), ['comeBack']);
  assert.equal(cleared.memo.restIn, undefined);
});

test('no come-back hint after an attack took the sector: all its enemies are new (#606, decision 34)', () => {
  const taken = new Set(['C3']);
  const defends = moments({ here: 'C3', cleared: taken, attackShown: true, enemiesDestroyed: 2 });
  assert.equal(defends.memo.shotIn, undefined, 'the attack\'s enemies do not stay gone');
  const fallen = moments({ here: 'C3', enemiesDestroyed: 2 }, defends.memo);
  assert.ok(!moments({ here: 'D4', enemiesDestroyed: 2 }, fallen.memo).due.includes('comeBack'), 'lost: nothing stayed gone');
  const again = moments({ here: 'C3', enemiesDestroyed: 3 }, fallen.memo);
  assert.ok(moments({ here: 'D4', enemiesDestroyed: 3 }, again.memo).due.includes('comeBack'), 'one of the new garrison does');

  const before = moments({ here: 'C3', enemiesDestroyed: 1 });
  const cleared = moments({ here: 'C3', enemiesDestroyed: 1, cleared: taken }, before.memo);
  const lostAgain = moments({ here: 'C3', enemiesDestroyed: 1 }, cleared.memo);
  assert.ok(!moments({ here: 'D4', enemiesDestroyed: 1 }, lostAgain.memo).due.includes('comeBack'), 'cleared and lost while the ship stayed');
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
  assert.deepEqual(overIn(hit), []);
  assert.deepEqual(hit.due, ['frontShield']);
  assert.deepEqual(moments({ hullHitsPastShield: 1 }, hit.memo).due, []);
});

test('with another shield than the Front Shield, a hit brings no hint about the front, and ends one that shows (#606, decision 34)', () => {
  const hit = moments({ hullHitsPastShield: 1, frontShield: false });
  assert.deepEqual([hit.due, overIn(hit)], [[], ['frontShield']]);
  assert.deepEqual(moments({ hullHitsPastShield: 1 }, hit.memo).due, [], 'the old hit brings nothing once the Front Shield is fitted');
});

const friend = (over: Partial<FriendShip>): FriendShip => ({ id: 'mira', damage: MAX_DAMAGE, onScreen: true, near: false, ...over });

test('a downed friend on screen brings the revive hint, which stays due while the ship is next to them (#606, decision 34)', () => {
  const seen = moments({ friends: [friend({})] });
  assert.deepEqual([seen.due, seen.done], [['revive'], []]);
  const beside = moments({ friends: [friend({ near: true })] }, seen.memo);
  assert.deepEqual([beside.due, beside.done, overIn(beside)], [['revive'], [], []], 'going down next to the player uses nothing up');
  assert.deepEqual(moments({ friends: [friend({ onScreen: false })] }).due, [], 'not on screen');
  assert.deepEqual(moments({ friends: [friend({ damage: 0 })] }).due, [], 'not down');
});

test('a friend brought back next to the player does the revive hint; one who respawned, came back elsewhere or left ends it', () => {
  const { memo } = moments({ friends: [friend({ near: true })] });
  const back = moments({ friends: [friend({ near: true, damage: MAX_DAMAGE - 1 })] }, memo);
  assert.deepEqual([back.due, back.done, overIn(back)], [[], ['revive'], []]);
  assert.deepEqual(moments({ friends: [friend({ near: true, damage: 0 })] }, back.memo).done, [], 'only as they come back');
  for (const [what, friends] of [
    ['a whole hull is a respawn', [friend({ near: true, damage: 0 })]],
    ['brought back by another friend', [friend({ damage: MAX_DAMAGE - 1 })]],
    ['left the game', []],
  ] as const) {
    const gone = moments({ friends }, memo);
    assert.deepEqual([gone.due, gone.done, overIn(gone)], [[], [], ['revive']], what);
    assert.deepEqual(gone.memo, NO_HINT_MEMO, what);
  }
  const another = moments({ friends: [friend({ damage: 0 }), friend({ id: 'kai' })] }, memo);
  assert.deepEqual([another.due, overIn(another)], [['revive'], []], 'another friend is still down on screen');
  const offScreen = moments({ friends: [friend({ onScreen: false })] }, memo);
  assert.deepEqual([offScreen.due, overIn(offScreen)], [[], []], 'still down, only off the screen');
  assert.deepEqual(overIn(moments({ friends: [] }, offScreen.memo)), ['revive'], 'and still followed there');
});

const lost = (over: Partial<LostShip>): LostShip => ({ id: 1, held: true, onScreen: true, distance: 200, ...over });

test('a ship that needs help on screen brings the rescue hint, guarded or not, which stays due while the ship is next to it (#606, decisions 12 and 34)', () => {
  const guarded = moments({ ships: [lost({})] });
  assert.deepEqual([guarded.due, guarded.done, guarded.secondStep], [['rescue'], [], []]);
  const free = moments({ ships: [lost({ held: false, distance: 20 })] }, guarded.memo);
  assert.deepEqual([free.due, free.done, overIn(free), free.secondStep], [['rescue'], [], [], ['rescue']], 'the guards are gone');
  assert.deepEqual(moments({ ships: [lost({ onScreen: false })] }).due, []);
});

test('the rescue hint speaks of the nearest ship on screen', () => {
  const near = lost({ id: 1, distance: 100 });
  const far = lost({ id: 2, distance: 300 });
  const steps = (ships: LostShip[]) => moments({ ships }).secondStep;
  assert.deepEqual(steps([far, { ...near, held: false }]), ['rescue']);
  assert.deepEqual(steps([{ ...far, held: false }, near]), []);
  assert.deepEqual(steps([{ ...near, held: false, onScreen: false }, far]), [], 'one off the screen is not meant');
  assert.deepEqual(steps([{ ...near, held: false, onScreen: false }, { ...far, onScreen: false }]), ['rescue'], 'with none on screen, the nearest');
});

test('a ship saved next to the player does the rescue hint; one that is gone otherwise ends it', () => {
  const { memo } = moments({ ships: [lost({ held: false })] });
  const saved = moments({ ships: [], shipsSaved: 1 }, memo);
  assert.deepEqual([saved.done, overIn(saved)], [['rescue'], []]);
  assert.deepEqual(moments({ ships: [], shipsSaved: 1 }, saved.memo).done, [], 'once per ship');
  const gone = moments({ ships: [] }, memo);
  assert.deepEqual([gone.done, overIn(gone)], [[], ['rescue']]);
  const another = moments({ ships: [lost({ id: 2 })] }, memo);
  assert.deepEqual([another.due, overIn(another)], [['rescue'], []], 'another ship on screen still needs help');
});

test('the respawn hint waits for a charge and a squadmate online, and a respawn beside a friend does it (#606, decision 34)', () => {
  assert.deepEqual(moments({ respawnCharges: 1 }).due, [], 'alone, J does nothing');
  assert.deepEqual(moments({ squadmateOnline: true }).due, [], 'no charge yet');
  const both = moments({ respawnCharges: 1, squadmateOnline: true });
  assert.deepEqual([both.due, both.over], [['respawn'], []]);
  assert.deepEqual(moments({ respawnCharges: 1 }).over, ['respawn'], 'the squadmate left');
  assert.deepEqual(moments({ respawnsBeside: 1 }).done, ['respawn']);
});

test('a respawn just earned by saving a ship brings its hint at once; one from before does not (#606, decision 35)', () => {
  const before = moments({ respawnCharges: 1, squadmateOnline: true });
  assert.deepEqual([before.due, before.atOnce], [['respawn'], []]);
  const earned = moments({ respawnCharges: 2, chargesEarned: 1, squadmateOnline: true }, before.memo);
  assert.deepEqual([earned.due, earned.atOnce], [['respawn'], ['respawn']]);
  assert.deepEqual(moments({ respawnCharges: 2, chargesEarned: 1, squadmateOnline: true }, earned.memo).atOnce, [], 'once per save');
  const alone = moments({ respawnCharges: 1, chargesEarned: 1 });
  assert.deepEqual([alone.due, alone.atOnce], [[], []], 'nobody to respawn next to');
  assert.deepEqual(moments({ respawnCharges: 1, chargesEarned: 1, squadmateOnline: true }, alone.memo).atOnce, [], 'a squadmate who comes later brings it in the normal order');
});

test('the hint about the strengths of the parts is due while the player has two of one kind (#606, decision 36)', () => {
  assert.deepEqual(moments({ choosesParts: true }).due, ['parts']);
  assert.deepEqual(moments({ choosesParts: true, missionArrow: true }).due, ['arrow', 'parts']);
});

test('the force field brings its hint while it zaps the ship, with the second step once the Dreadnought is awake (#606, decision 34)', () => {
  const asleep = moments({ zapping: true });
  assert.deepEqual([asleep.due, asleep.secondStep], [['forceField'], []]);
  const awake = moments({ zapping: true, dreadnoughtAwake: true });
  assert.deepEqual([awake.due, awake.secondStep], [['forceField'], ['forceField']]);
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
