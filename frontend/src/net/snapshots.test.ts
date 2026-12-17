import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create, type MessageInitShape } from '@bufbuild/protobuf';

import { EnemyFaction, EnemyKind, SnapshotSchema, Weapon } from '../gen/voidmarch/v1/messages_pb.js';
import { SnapshotReader } from './snapshots.ts';

type SnapshotInit = MessageInitShape<typeof SnapshotSchema>;

const snapshot = (init: SnapshotInit) => create(SnapshotSchema, init);

const mo = { playerId: 'mo', name: 'Mo', color: 0xffb070, squadron: 'Alpha', loadout: { weapon: Weapon.ZAPPER, weaponTier: 2 } };

test('a seat keeps the info it came with, and its numbers come back in px and radians', () => {
  const reader = new SnapshotReader();
  const first = reader.read(snapshot({ tick: 1, seats: [{ seat: 1, info: mo, x: 80, y: -4, vx: 16, angle: 1024, damage: 1 }] }));
  assert.deepEqual(first.players, [
    {
      playerId: 'mo',
      name: 'Mo',
      color: 0xffb070,
      ownerId: '',
      squadron: 'Alpha',
      ship: {
        x: 10,
        y: -0.5,
        vx: 2,
        vy: 0,
        angle: Math.PI / 2,
        thrusting: false,
        loadout: { weapon: 'zapper', engine: 'base', shield: 'front', weaponTier: 2, engineTier: 0, shieldTier: 0 },
        damage: 1,
        shield: 0,
        revive: 0,
      },
    },
  ]);

  const later = reader.read(snapshot({ tick: 2, seats: [{ seat: 1, x: 88 }] }));
  assert.deepEqual(
    later.players.map((p) => [p.playerId, p.name, p.ship.x, p.ship.loadout.weapon]),
    [['mo', 'Mo', 11, 'zapper']],
  );
});

test('a seat whose info never came is left out', () => {
  const reader = new SnapshotReader();
  const read = reader.read(snapshot({ tick: 1, seats: [{ seat: 3, x: 8 }] }));
  assert.deepEqual(read.players, []);
});

test('a changed or reused seat reads as its new ship', () => {
  const reader = new SnapshotReader();
  reader.read(snapshot({ tick: 1, seats: [{ seat: 1, info: mo }] }));
  const changed = reader.read(snapshot({ tick: 2, seats: [{ seat: 1, info: { ...mo, squadron: 'Beta' } }] }));
  assert.equal(changed.players[0]?.squadron, 'Beta');

  // Mo left, and Sanne's companion took the seat.
  const reused = reader.read(snapshot({ tick: 3, seats: [{ seat: 1, info: { playerId: 'sanne/1', name: 'Sanne', ownerId: 'sanne' } }] }));
  assert.deepEqual(
    reused.players.map((p) => [p.playerId, p.ownerId]),
    [['sanne/1', 'sanne']],
  );
  const after = reader.read(snapshot({ tick: 4, seats: [{ seat: 1 }] }));
  assert.equal(after.players[0]?.playerId, 'sanne/1');
});

test('an enemy keeps its info while it is in the snapshots, and needs it again once it was out', () => {
  const reader = new SnapshotReader();
  const info = { kind: EnemyKind.FRIGATE, faction: EnemyFaction.NAIRAN, maxHp: 900 };
  const first = reader.read(snapshot({ tick: 1, enemyStatuses: [{ enemyId: 7, info, x: -16, angle: -2048, vy: 8, hp: 800, shield: 50, repairing: 2, leavesAt: 300 }] }));
  assert.deepEqual(first.enemies, [
    {
      enemyId: 7,
      kind: EnemyKind.FRIGATE,
      faction: EnemyFaction.NAIRAN,
      x: -2,
      y: 0,
      angle: -Math.PI,
      vx: 0,
      vy: 1,
      hp: 800,
      maxHp: 900,
      shield: 50,
      repairing: 2,
      leavesAt: 300,
    },
  ]);
  const kept = reader.read(snapshot({ tick: 2, enemyStatuses: [{ enemyId: 7, hp: 700 }] }));
  assert.deepEqual(
    kept.enemies.map((e) => [e.kind, e.maxHp, e.hp]),
    [[EnemyKind.FRIGATE, 900, 700]],
  );
  const rescaled = reader.read(snapshot({ tick: 3, enemyStatuses: [{ enemyId: 7, info: { ...info, maxHp: 450 }, hp: 350 }] }));
  assert.equal(rescaled.enemies[0]?.maxHp, 450);

  assert.deepEqual(reader.read(snapshot({ tick: 4 })).enemies, []);
  assert.deepEqual(reader.read(snapshot({ tick: 5, enemyStatuses: [{ enemyId: 7 }] })).enemies, [], 'back without its info');
  const back = reader.read(snapshot({ tick: 6, enemyStatuses: [{ enemyId: 7, info }] }));
  assert.equal(back.enemies[0]?.kind, EnemyKind.FRIGATE);
});

test('reset forgets every seat and enemy, for a new connection', () => {
  const reader = new SnapshotReader();
  reader.read(snapshot({ tick: 1, seats: [{ seat: 1, info: mo }], enemyStatuses: [{ enemyId: 7, info: { kind: EnemyKind.SCOUT } }] }));
  reader.reset();
  const read = reader.read(snapshot({ tick: 2, seats: [{ seat: 1 }], enemyStatuses: [{ enemyId: 7 }], derelicts: [{ derelictId: 4 }] }));
  assert.deepEqual([read.tick, read.players, read.enemies, read.derelicts.map((d) => d.derelictId)], [2, [], [], [4]]);
});
