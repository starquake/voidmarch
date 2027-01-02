import { FACTION_NAMES, type EnemyKind } from '../sim/enemies.ts';
import { GRID_RINGS, RING_FACTIONS, type EnemyFaction } from '../sim/rules.gen.ts';
import { MISSION_BANNER_MS, STORY_BANNER_MS } from '../sim/tuning.ts';

/** The ring a faction's Dreadnought opens: the one beyond the last ring that faction holds (#140). */
export const ringOpenedBy = (faction: EnemyFaction): number => RING_FACTIONS.lastIndexOf(faction) + 1;

/** The line that introduces the fleet of a ring that opens (#656, decision 6). */
const FLEET_LINES: Readonly<Record<number, string>> = {
  2: 'The Nairan say it was always theirs. Expect a polite letter.',
  3: 'The Nautolan were here before the stars. You are too loud.',
};

/** How long a banner of lines stays: longer when it introduces a fleet. */
export function bannerMs(lines: readonly string[]): number {
  return Object.values(FLEET_LINES).some((line) => lines.includes(line)) ? STORY_BANNER_MS : MISSION_BANNER_MS;
}

/**
 * The banner when a boss falls with a part for those near it: a Dreadnought
 * says what it opened and whose ring that is (#656), or the season won for the
 * finale (#125, #140, #153), a Battlecruiser only that it fell (#94); then the
 * part this player won, if any.
 */
export function bossFellBanner(kind: EnemyKind, faction: EnemyFaction, part: string | undefined): string[] {
  const ring = ringOpenedBy(faction);
  const lines =
    kind === 'dreadnought'
      ? [`The ${FACTION_NAMES[faction]} Dreadnought is destroyed`, ring > GRID_RINGS ? 'The season is won.' : `Ring ${String(ring)} is open.`]
      : [`The ${FACTION_NAMES[faction]} Battlecruiser is destroyed`];
  const fleet = FLEET_LINES[ring];
  if (kind === 'dreadnought' && fleet !== undefined) {
    lines.push(fleet);
  }
  if (part !== undefined) {
    lines.push(`Reward: ${part}`);
  }

  return lines;
}

/** "Ring 3" or "Rings 2 and 3": the rings from first to last. */
function ringNames(first: number, last: number): string {
  if (first === last) {
    return `Ring ${String(last)} has`;
  }
  const rings = Array.from({ length: last - first + 1 }, (_, i) => String(first + i));

  return `Rings ${rings.slice(0, -1).join(', ')} and ${rings.at(-1) ?? ''} have`;
}

/**
 * The banner when open rings close again (#125, #140), or undefined for any
 * other change: the first frontier a client hears, or rings opening.
 */
export function ringsClosedBanner(before: number, after: number): string[] | undefined {
  if (before < 2 || after >= before) {
    return undefined;
  }

  return [
    `${ringNames(after + 1, before)} closed`,
    `Ring ${String(after)} has fewer than 4 cleared sectors now. Clear them again to bring a new Dreadnought.`,
  ];
}

/** The banner a few seconds before a Dreadnought raids sector (#223): where, but not how to drive it off. */
export function raidBanner(faction: EnemyFaction, sector: string): string[] {
  return [`The ${FACTION_NAMES[faction]} Dreadnought is coming`, `It attacks sector ${sector}.`];
}

/**
 * Which raid this page warned about, so a reconnect during the warning, which
 * the server sends it again, doesn't show its banner and play its sound twice,
 * as EventAnnouncer does for world events (#411).
 */
export class RaidAnnouncer {
  /** The raid last warned about, by faction, sector and arrival tick. */
  private warnedOf: string | undefined;

  /** A raid's warning; returns its banner unless this page showed it already. */
  warned(faction: EnemyFaction, sector: string, tick: number): string[] | undefined {
    const raid = `${faction}:${sector}@${String(tick)}`;
    if (raid === this.warnedOf) {
      return undefined;
    }
    this.warnedOf = raid;

    return raidBanner(faction, sector);
  }
}

/**
 * The banner when a raiding Dreadnought teleports out (#223): driven off,
 * with the part this player won, if any, or gone on its own.
 */
export function raidEndedBanner(faction: EnemyFaction, drivenOff: boolean, part: string | undefined): string[] {
  const name = `${FACTION_NAMES[faction]} Dreadnought`;
  if (!drivenOff) {
    return [`The ${name} flew away`];
  }
  const lines = [`We drove the ${name} away`, 'Its damage stays.'];
  if (part !== undefined) {
    lines.push(`Reward: ${part}`);
  }

  return lines;
}
