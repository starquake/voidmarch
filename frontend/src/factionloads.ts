import type { EnemyFaction } from './sim/enemies.ts';

/**
 * Which factions' ship sheets are in, which are on their way, and what waits
 * for each (#237): the bookkeeping of loading a faction's sheets mid-play.
 */
export class FactionLoads {
  private readonly loaded = new Set<EnemyFaction>();
  /** The keys still to arrive, by faction, while its sheets load. */
  private readonly pending = new Map<EnemyFaction, Set<string>>();
  private readonly waiting = new Map<EnemyFaction, (() => void)[]>();

  /** Starts with the factions boot loads already in. */
  constructor(loaded: readonly EnemyFaction[]) {
    for (const faction of loaded) {
      this.loaded.add(faction);
    }
  }

  /** Whether faction's sheets are neither in nor on their way, so a load should start. */
  idle(faction: EnemyFaction): boolean {
    return !this.loaded.has(faction) && !this.pending.has(faction);
  }

  /**
   * Starts faction's load, waiting for keys: true if the caller should finish
   * it at once, as nothing is left to arrive.
   */
  start(faction: EnemyFaction, keys: readonly string[]): boolean {
    this.pending.set(faction, new Set(keys));

    return keys.length === 0;
  }

  /** Notes key has arrived; the faction whose last key it was, to finish, or undefined. */
  fileLoaded(key: string): EnemyFaction | undefined {
    for (const [faction, keys] of this.pending) {
      if (keys.delete(key) && keys.size === 0) {
        return faction;
      }
    }

    return undefined;
  }

  /** Drops the load key belongs to, so the next need starts it again. */
  fileFailed(key: string): void {
    for (const [faction, keys] of this.pending) {
      if (keys.has(key)) {
        this.pending.delete(faction);
      }
    }
  }

  /**
   * Drops every load still waiting for keys once the loader's pass is over,
   * so the next need starts it again: a sheet that fails to decode reports no
   * error of its own.
   */
  settle(): void {
    this.pending.clear();
  }

  /** Marks faction in, and runs everything that waited for it, in order. */
  finish(faction: EnemyFaction): void {
    this.pending.delete(faction);
    this.loaded.add(faction);
    const waiting = this.waiting.get(faction) ?? [];
    this.waiting.delete(faction);
    for (const fn of waiting) {
      fn();
    }
  }

  /** Runs fn once faction's sheets are in: now, if they are. */
  whenLoaded(faction: EnemyFaction, fn: () => void): void {
    if (this.loaded.has(faction)) {
      fn();

      return;
    }
    const waiting = this.waiting.get(faction) ?? [];
    waiting.push(fn);
    this.waiting.set(faction, waiting);
  }
}
