import type {
  DerelictState,
  EnemyFaction,
  EnemyInfo,
  EnemyKind,
  PlayerInfo,
  Snapshot,
} from '../gen/voidmarch/v1/messages_pb.js';
import { fromAngle, fromPixels, fromSeat, type RemoteShip } from './mapping.ts';

/** Another player's ship, or a companion, in a snapshot, with what is sent about it once. */
export interface SnapshotShip {
  playerId: string;
  name: string;
  color: number;
  /** Set for a companion: its owner's id. */
  ownerId: string;
  squadron: string;
  ship: RemoteShip;
}

/** An enemy in a snapshot, with what is sent about it once, in px, px/s and radians. */
export interface SnapshotEnemy {
  enemyId: number;
  kind: EnemyKind;
  faction: EnemyFaction;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  /** A boss's health bar (#89); zero for the rest. */
  hp: number;
  maxHp: number;
  shield: number;
  repairing: number;
  leavesAt: number;
}

/** A snapshot as the scenes use it. */
export interface ReadSnapshot {
  tick: number;
  players: SnapshotShip[];
  enemies: SnapshotEnemy[];
  derelicts: DerelictState[];
}

/**
 * Reads one connection's snapshots (#240). What rarely changes, a seat's
 * player and an enemy's kind, comes only when this client doesn't have it
 * yet, so the reader keeps it: every seat's info until the connection
 * ends, since a seat's new ship always comes with its own, and each enemy's
 * while it is in the snapshots, since one back in them comes with it again.
 */
export class SnapshotReader {
  private seats = new Map<number, PlayerInfo>();
  private enemies = new Map<number, EnemyInfo>();

  /** Forgets everything, for a new connection: the server starts over too. */
  reset(): void {
    this.seats.clear();
    this.enemies.clear();
  }

  /** The next snapshot, leaving out a seat or an enemy whose info never came. */
  read(snapshot: Snapshot): ReadSnapshot {
    const players: SnapshotShip[] = [];
    for (const seat of snapshot.seats) {
      if (seat.info !== undefined) {
        this.seats.set(seat.seat, seat.info);
      }
      const info = this.seats.get(seat.seat);
      if (info === undefined) {
        continue;
      }
      players.push({
        playerId: info.playerId,
        name: info.name,
        color: info.color,
        ownerId: info.ownerId,
        squadron: info.squadron,
        ship: fromSeat(seat, info.loadout),
      });
    }

    const enemies: SnapshotEnemy[] = [];
    const known = new Map<number, EnemyInfo>();
    for (const status of snapshot.enemyStatuses) {
      const info = status.info ?? this.enemies.get(status.enemyId);
      if (info === undefined) {
        continue;
      }
      known.set(status.enemyId, info);
      enemies.push({
        enemyId: status.enemyId,
        kind: info.kind,
        faction: info.faction,
        x: fromPixels(status.x),
        y: fromPixels(status.y),
        angle: fromAngle(status.angle),
        vx: fromPixels(status.vx),
        vy: fromPixels(status.vy),
        hp: status.hp,
        maxHp: info.maxHp,
        shield: status.shield,
        repairing: status.repairing,
        leavesAt: status.leavesAt,
      });
    }
    this.enemies = known;

    return { tick: snapshot.tick, players, enemies, derelicts: snapshot.derelicts };
  }
}
