import { DERELICT_HOLD_RADIUS, MAX_RESPAWN_CHARGES, REVIVE_RADIUS } from '../sim/rules.gen.ts';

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

/**
 * The HUD notice for a rescue: who did it, with the respawn charges this
 * player now holds when the rescue earned them one (#433).
 */
export function rescueNotice(name: string, charges?: number): string {
  const rescued = `${name} rescued a ship`;

  return charges === undefined ? rescued : `${rescued} · respawn charge ${String(charges)} of ${String(MAX_RESPAWN_CHARGES)}`;
}
