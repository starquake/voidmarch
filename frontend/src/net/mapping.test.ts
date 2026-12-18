import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create } from '@bufbuild/protobuf';

import { EnemyFaction, EnemyKind, Engine, SeatStateSchema, Shield, UnlockSchema, Weapon } from '../gen/voidmarch/v1/messages_pb.js';
import { ENGINES, SHIELDS, WEAPONS } from '../sim/loadout.ts';
import { MAX_TIER, WIRE_UNITS_PER_PIXEL, WIRE_UNITS_PER_TURN } from '../sim/rules.gen.ts';
import type { Ship } from '../simwasm.ts';
import {
  fromEnemyFaction,
  fromEnemyKind,
  fromAngle,
  fromLoadout,
  fromPart,
  fromPixels,
  fromSeat,
  fromUnlocks,
  fromWeapon,
  tierOf,
  toShipState,
  toWeapon,
} from './mapping.ts';

/** A ship at (x, y), at rest, with the default parts. */
const createShip = (x: number, y: number): Ship => ({
  x,
  y,
  vx: 0,
  vy: 0,
  angle: -Math.PI / 2,
  thrusting: false,
  loadout: { weapon: 'autoCannon', engine: 'base', shield: 'front', weaponTier: 0, engineTier: 0, shieldTier: 0 },
  damage: 0,
  shield: 3,
  sinceHit: 0,
  downFor: 0,
  revive: 0,
  cooldown: 0,
  charging: 0,
  nextMuzzle: 0,
  rotationSnap: 0,
});

test('every loadout survives the round trip through the wire', () => {
  for (const weapon of WEAPONS) {
    for (const engine of ENGINES) {
      for (const shield of SHIELDS) {
        const ship = { ...createShip(12, -3), loadout: { weapon, engine, shield, weaponTier: 3, engineTier: 2, shieldTier: 1 }, angle: 1.5, thrusting: true, damage: 2, shield: 1.5, revive: 0 };
        const remote = fromSeat(create(SeatStateSchema, { x: 96, y: -24, angle: 1024, thrusting: true, damage: 2, shield: 1.5 }), toShipState(ship).loadout);
        assert.deepEqual(remote, { x: 12, y: -3, vx: 0, vy: 0, angle: Math.PI / 2, thrusting: true, loadout: { weapon, engine, shield, weaponTier: 3, engineTier: 2, shieldTier: 1 }, damage: 2, shield: 1.5, revive: 0 });
      }
    }
  }
});

test('fixed-point positions, velocities and angles come back in px, px/s and radians (#240)', () => {
  assert.equal(fromPixels(8 * 5445), 5445);
  assert.equal(fromPixels(-3), -0.375);
  assert.equal(fromAngle(-2048), -Math.PI);
  assert.equal(fromAngle(WIRE_UNITS_PER_TURN / 4), Math.PI / 2);
  const remote = fromSeat(create(SeatStateSchema, { vx: -2400, vy: 4, revive: 0.5 }), undefined);
  assert.deepEqual([remote.vx, remote.vy, remote.revive], [-300, 0.5, 0.5]);
  assert.equal(WIRE_UNITS_PER_PIXEL, 8);
});

test('weapons map both ways', () => {
  for (const weapon of WEAPONS) {
    assert.equal(fromWeapon(toWeapon(weapon)), weapon);
  }
});

test('unknown or missing parts fall back to the defaults', () => {
  const remote = fromSeat(create(SeatStateSchema, { x: 8, damage: 99 }), undefined);
  assert.deepEqual(remote.loadout, { weapon: 'autoCannon', engine: 'base', shield: 'front', weaponTier: 0, engineTier: 0, shieldTier: 0 });
  assert.equal(remote.damage, 3);
  assert.equal(fromWeapon(Weapon.UNSPECIFIED), 'autoCannon');
});

test('enemy kinds map from the wire', () => {
  assert.equal(fromEnemyKind(EnemyKind.SCOUT), 'scout');
  assert.equal(fromEnemyKind(EnemyKind.FIGHTER), 'fighter');
  assert.equal(fromEnemyKind(EnemyKind.DREADNOUGHT), 'dreadnought');
  assert.equal(fromEnemyKind(EnemyKind.FRIGATE), 'frigate');
  assert.equal(fromEnemyKind(EnemyKind.BOMBER), 'bomber');
  assert.equal(fromEnemyKind(EnemyKind.TORPEDO), 'torpedo');
  assert.equal(fromEnemyKind(EnemyKind.SUPPORT), 'support');
  assert.equal(fromEnemyKind(EnemyKind.BATTLECRUISER), 'battlecruiser');
  assert.equal(fromEnemyKind(EnemyKind.UNSPECIFIED), 'scout');
});

test('enemy factions map from the wire, unset as the Kla\'ed', () => {
  assert.equal(fromEnemyFaction(EnemyFaction.KLAED), 'klaed');
  assert.equal(fromEnemyFaction(EnemyFaction.NAIRAN), 'nairan');
  assert.equal(fromEnemyFaction(EnemyFaction.NAUTOLAN), 'nautolan');
  assert.equal(fromEnemyFaction(EnemyFaction.UNSPECIFIED), 'klaed');
});


test('a wire tier above Hyper is held to Hyper', () => {
  assert.equal(tierOf(undefined), 0);
  assert.equal(tierOf(2), 2);
  assert.equal(tierOf(9), MAX_TIER);
});

test('wire parts and unlocks map to the sim ids', () => {
  const unlocks = fromUnlocks([
    create(UnlockSchema, { part: { kind: { case: 'weapon', value: Weapon.ZAPPER } }, tier: 2 }),
    create(UnlockSchema, { part: { kind: { case: 'engine', value: Engine.BURST } }, tier: 9 }),
    create(UnlockSchema, { part: { kind: { case: 'shield', value: Shield.ROUND } }, tier: 0 }),
    create(UnlockSchema, { tier: 1 }),
  ]);
  assert.deepEqual(
    [...unlocks],
    [
      ['zapper', 2],
      ['burst', MAX_TIER],
      ['round', 0],
    ],
  );
  assert.equal(fromPart(undefined), undefined);
});

test('a wire loadout maps with its tiers, and a missing one is the default', () => {
  assert.deepEqual(fromLoadout({ $typeName: 'voidmarch.v1.Loadout', weapon: Weapon.ZAPPER, engine: Engine.BURST, shield: Shield.ROUND, weaponTier: 3, engineTier: 1, shieldTier: 0 }), {
    weapon: 'zapper',
    engine: 'burst',
    shield: 'round',
    weaponTier: 3,
    engineTier: 1,
    shieldTier: 0,
  });
  assert.equal(fromLoadout(undefined).weapon, 'autoCannon');
});
