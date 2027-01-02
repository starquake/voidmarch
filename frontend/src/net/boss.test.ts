import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bossBar, bossFallShakes, type DrawnBoss } from './boss.ts';
import { BATTLECRUISER_SHIELD, DREADNOUGHT_BASE_HP, DREADNOUGHT_SHIELD, FRIGATE_REACH, FRIGATE_SHIELD } from '../sim/rules.gen.ts';
import { BOSS_FALL_SHAKE_RANGE } from '../sim/tuning.ts';

const frigate = (over: Partial<DrawnBoss> = {}): DrawnBoss => ({
  kind: 'frigate',
  faction: 'klaed',
  x: 0,
  y: 0,
  hp: 96,
  maxHp: 130,
  shield: FRIGATE_SHIELD / 2,
  raiding: false,
  captain: 0,
  ...over,
});

test("the bar names a boss by its faction", () => {
  assert.equal(bossBar([frigate({ faction: 'nairan' })], 0, 0)?.name, 'NAIRAN FRIGATE');
  assert.equal(bossBar([frigate({ faction: 'nautolan' })], 0, 0)?.name, 'NAUTOLAN FRIGATE');
});

test('the bar names the Frigate and shows its health and shield, not what it was scaled for', () => {
  assert.deepEqual(bossBar([frigate()], 100, 0), {
    name: "KLA'ED FRIGATE",
    note: '',
    health: 96 / 130,
    shield: 0.5,
    text: '96 / 130',
  });
});

test('the bar names the Dreadnought and fills its shield against its own size', () => {
  const max = DREADNOUGHT_BASE_HP * 4;
  const dreadnought = frigate({ kind: 'dreadnought', hp: max / 2, maxHp: max, shield: DREADNOUGHT_SHIELD / 4 });
  assert.deepEqual(bossBar([dreadnought], 0, 0), {
    name: "KLA'ED DREADNOUGHT",
    note: '',
    health: 0.5,
    shield: 0.25,
    text: `${String(max / 2)} / ${String(max)}`,
  });
});

test('the bar names the Battlecruiser and fills its shield against its own size (#94)', () => {
  const cruiser = frigate({ kind: 'battlecruiser', hp: 150, maxHp: 300, shield: BATTLECRUISER_SHIELD / 2 });
  assert.deepEqual(bossBar([cruiser], 0, 0), {
    name: "KLA'ED BATTLECRUISER",
    note: '',
    health: 0.5,
    shield: 0.5,
    text: '150 / 300',
  });
});

test("a raiding Dreadnought's bar reads RAID, and keeps where it's driven off a surprise", () => {
  const max = DREADNOUGHT_BASE_HP * 4;
  const raider = frigate({ kind: 'dreadnought', hp: max / 2, maxHp: max, shield: 0, raiding: true });
  assert.deepEqual(bossBar([raider], 0, 0), {
    name: "KLA'ED DREADNOUGHT · RAID",
    note: '',
    health: 0.5,
    shield: 0,
    text: `${String(max / 2)} / ${String(max)}`,
  });
});

test('the bar shows only within reach, for the nearest boss', () => {
  assert.equal(bossBar([frigate()], FRIGATE_REACH + 1, 0), undefined);
  assert.equal(bossBar([], 0, 0), undefined);
  const far = frigate({ x: 500, hp: 10 });
  assert.equal(bossBar([far, frigate()], 100, 0)?.text, '96 / 130');
});

test('the fills stay between 0 and 1, and an enemy without health has no bar', () => {
  const bar = bossBar([frigate({ hp: -3, shield: FRIGATE_SHIELD * 2 })], 0, 0);
  assert.ok(bar !== undefined);
  assert.equal(bar.health, 0);
  assert.equal(bar.shield, 1);
  assert.equal(bar.text, '0 / 130');
  assert.equal(bossBar([frigate({ maxHp: 0 })], 0, 0), undefined);
  assert.equal(bossBar([frigate({ kind: 'fighter' })], 0, 0), undefined);
});

test('a boss falling on or near the screen shakes it', () => {
  assert.equal(bossFallShakes('frigate', 100, 50, 0, 0), true);
  assert.equal(bossFallShakes('dreadnought', 0, BOSS_FALL_SHAKE_RANGE, 0, 0), true);
  assert.equal(bossFallShakes('battlecruiser', 0, BOSS_FALL_SHAKE_RANGE, 0, 0), true);
  assert.equal(bossFallShakes('frigate', 1000 + BOSS_FALL_SHAKE_RANGE, 1000, 1000, 1000), true);
});

test('a boss falling far off screen shakes nothing', () => {
  assert.equal(bossFallShakes('frigate', BOSS_FALL_SHAKE_RANGE + 1, 0, 0, 0), false);
  assert.equal(bossFallShakes('dreadnought', 3000, -2000, 0, 0), false);
});

test('a smaller enemy falling shakes nothing, however close', () => {
  for (const kind of ['scout', 'fighter', 'bomber', 'torpedo', 'support'] as const) {
    assert.equal(bossFallShakes(kind, 0, 0, 0, 0), false, kind);
  }
});

test("the bar has the captain's name before the boss's, and says where a captain who switched sides is from (#417)", () => {
  const own = bossBar([frigate({ captain: 6 })], 0, 0);
  assert.equal(own?.name, "BO'BBOKH GRA'VVAK · KLA'ED FRIGATE");
  assert.equal(own.note, '');
  const traitor = bossBar([frigate({ captain: 6, faction: 'nairan' })], 0, 0);
  assert.equal(traitor?.name, "BO'BBOKH GRA'VVAK · NAIRAN FRIGATE");
  assert.equal(traitor.note, "On loan from the Kla'ed");
  assert.equal(bossBar([frigate({ captain: 99 })], 0, 0)?.name, "KLA'ED FRIGATE", 'one this client does not know');
});
