import { DERELICT_HOLD_RADIUS, MAX_RESPAWN_CHARGES, REVIVE_RADIUS } from '../sim/rules.gen.ts';
import type { TimedNotice } from '../sim/hud.ts';
import { RESCUE_NOTICE_MS } from '../sim/tuning.ts';

/** A derelict's label (#52): that the ship needs help (#606), and the time left before it drifts off, as m:ss. */
export function derelictLabel(goneTick: number, tick: number, tickRate: number): string {
  const seconds = Math.max(0, Math.ceil((goneTick - tick) / tickRate));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;

  return `SHIP NEEDS HELP ${String(m)}:${String(s).padStart(2, '0')}`;
}

/** A held derelict's label (#114): how many guards hold it, as far as the client sees, until they're gone. */
export function heldLabel(holders: number): string {
  if (holders <= 0) {
    return 'SHIP NEEDS HELP · GUARDED';
  }

  return `SHIP NEEDS HELP · ${String(holders)} ${holders === 1 ? 'GUARD' : 'GUARDS'}`;
}

/** Whether the guards of a derelict just left: it was held, and isn't now. A new one, held from the start (#114), is no such news. */
export function guardsGone(wasHeld: boolean | undefined, held: boolean): boolean {
  return wasHeld === true && !held;
}

/** Whether the player's ship was up and next to a derelict as it was saved, for the hint about it (#606). Saved is undefined for one not seen. */
export function savedBeside(ship: { x: number; y: number }, downed: boolean, saved: { x: number; y: number } | undefined): boolean {
  return saved !== undefined && !downed && Math.hypot(saved.x - ship.x, saved.y - ship.y) <= REVIVE_RADIUS;
}

/** How many of the enemies are near enough to hold a derelict at (x, y). */
export function holders(x: number, y: number, enemies: readonly { x: number; y: number }[]): number {
  return enemies.filter((e) => Math.hypot(e.x - x, e.y - y) < DERELICT_HOLD_RADIUS).length;
}

/** What a saved ship says (#656, decision 7). */
const THANKS = [
  'I was only parked here.',
  'Is the war still on? Oh.',
  'I told them to turn left.',
  'Tell nobody I ran out of fuel.',
  'I had it under control.',
  'Finally. I ate the last snack on Tuesday.',
] as const;

/** The thanks of a ship saved at the server's tick, which every client gets, so everyone reads the same one. */
export function shipThanks(tick: number): string {
  return THANKS[tick % THANKS.length] ?? THANKS[0];
}

/**
 * The HUD notice for a rescue at the server's tick: who did it, with the
 * respawn charges this player now holds when the rescue earned them one
 * (#433), and the ship's thanks on a second line, which make it
 * stay longer (#656).
 */
export function rescueNotice(name: string, tick: number, charges?: number): TimedNotice {
  const rescued = `${name} rescued a ship`;
  // Spaces that don't break, so a phone's narrow notice breaks before the charge, not inside it.
  const earned = charges === undefined ? '' : ` · respawn\u00a0charge\u00a0${String(charges)}\u00a0of\u00a0${String(MAX_RESPAWN_CHARGES)}`;

  return { text: `${rescued}${earned}\n"${shipThanks(tick)}"`, ms: RESCUE_NOTICE_MS };
}
