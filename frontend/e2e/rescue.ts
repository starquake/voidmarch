import type { DebugState } from '../src/debug.ts';

/** The e2e map's derelict spot, rescuable at once; the Frigate's waits held beside it (#114). */
export const SPOT = { x: -420, y: -120 };

/** The e2e map's derelict, as drawn. */
export const atSpot = (s: Pick<DebugState, 'derelicts'>): DebugState['derelicts'][number] | undefined =>
  s.derelicts.find((d) => Math.hypot(d.x - SPOT.x, d.y - SPOT.y) < 1);

/** What a rescue does on one look at the page. */
export type RescueStep =
  | { kind: 'rescued' }
  | { kind: 'down' }
  | { kind: 'wait' }
  | { kind: 'fly'; derelict: DebugState['derelicts'][number] };

/**
 * Decides a rescue's next step. A spot's derelict runs out of time like any
 * other and the spot gets a new one on the next tick, so a gap with the ship
 * up means waiting for it, not that the ship went down (#365).
 */
export function rescueStep(s: Pick<DebugState, 'rescues' | 'downed' | 'derelicts'>): RescueStep {
  if (s.rescues > 0) {
    return { kind: 'rescued' };
  }
  if (s.downed) {
    return { kind: 'down' };
  }
  const derelict = atSpot(s);

  return derelict === undefined ? { kind: 'wait' } : { kind: 'fly', derelict };
}
