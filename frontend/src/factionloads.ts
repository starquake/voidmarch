import type { EnemyFaction } from './sim/enemies.ts';
import { FACTION_RETRY_FIRST_MS, FACTION_RETRY_MAX_MS } from './sim/tuning.ts';

/**
 * Which factions' ship sheets are in, which are on their way, and what waits
 * for each (#237): the bookkeeping of loading a faction's sheets mid-play.
 */
export class FactionLoads {
  private readonly loaded = new Set<EnemyFaction>();
  /** The keys still to arrive, by faction, while its sheets load. */
  private readonly pending = new Map<EnemyFaction, Set<string>>();
  private readonly waiting = new Map<EnemyFaction, (() => void)[]>();
  /** Loads dropped in a row, by faction, for the retry's backoff. */
  private readonly failures = new Map<EnemyFaction, number>();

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

  /** Drops the load key belongs to, so it can start again; the factions dropped. */
  fileFailed(key: string): EnemyFaction[] {
    return this.drop([...this.pending].filter(([, keys]) => keys.has(key)).map(([faction]) => faction));
  }

  /**
   * Drops every load still waiting for keys once the loader's pass is over,
   * so it can start again: a sheet that fails to decode reports no error of
   * its own. The factions dropped.
   */
  settle(): EnemyFaction[] {
    return this.drop([...this.pending.keys()]);
  }

  private drop(factions: EnemyFaction[]): EnemyFaction[] {
    for (const faction of factions) {
      this.pending.delete(faction);
      this.failures.set(faction, (this.failures.get(faction) ?? 0) + 1);
    }

    return factions;
  }

  /**
   * How long to wait before asking for faction's sheets again, in ms: while
   * its last load was dropped and ships still wait for it, doubling with each
   * drop up to a cap. Undefined when no retry is due.
   */
  retryDelay(faction: EnemyFaction): number | undefined {
    const failures = this.failures.get(faction) ?? 0;
    if (failures === 0 || !this.idle(faction) || (this.waiting.get(faction)?.length ?? 0) === 0) {
      return undefined;
    }

    return Math.min(FACTION_RETRY_FIRST_MS * 2 ** (failures - 1), FACTION_RETRY_MAX_MS);
  }

  /** Marks faction in, and runs everything that waited for it, in order. */
  finish(faction: EnemyFaction): void {
    this.pending.delete(faction);
    this.failures.delete(faction);
    this.loaded.add(faction);
    const waiting = this.waiting.get(faction) ?? [];
    this.waiting.delete(faction);
    for (const fn of waiting) {
      fn();
    }
  }

  /** Runs fn once faction's sheets are in: now, if they are. Returns what stops it waiting. */
  whenLoaded(faction: EnemyFaction, fn: () => void): () => void {
    if (this.loaded.has(faction)) {
      fn();

      return () => undefined;
    }
    const waiting = this.waiting.get(faction) ?? [];
    waiting.push(fn);
    this.waiting.set(faction, waiting);

    return () => {
      const left = (this.waiting.get(faction) ?? []).filter((f) => f !== fn);
      this.waiting.set(faction, left);
    };
  }
}
