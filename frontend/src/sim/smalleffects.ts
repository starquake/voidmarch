import { MAX_DAMAGE, RED_EDGE_MAX_ALPHA, RED_EDGE_MIN_ALPHA, RED_EDGE_PERIOD_S, TRAIL_MAX_GAP, TRAIL_SPACING } from './tuning.ts';

/** A place in the world. */
export interface Point {
  x: number;
  y: number;
}

/** Whether one more hit takes the ship down: the red edge shows (#605). */
export const lowHull = (damage: number, downed: boolean): boolean => !downed && damage === MAX_DAMAGE - 1;

/** The red edge's alpha seconds after the hull got low: bright at once, then a slow pulse. */
export function redEdgeAlpha(seconds: number): number {
  const wave = 0.5 + 0.5 * Math.cos((2 * Math.PI * seconds) / RED_EDGE_PERIOD_S);

  return RED_EDGE_MIN_ALPHA + (RED_EDGE_MAX_ALPHA - RED_EDGE_MIN_ALPHA) * wave;
}

/**
 * The red edge at now, in seconds, given when the hull got low (since, or
 * undefined while it isn't): its alpha, 0 while hidden, and the new since.
 */
export function redEdge(damage: number, downed: boolean, now: number, since: number | undefined): { alpha: number; since: number | undefined } {
  if (!lowHull(damage, downed)) {
    return { alpha: 0, since: undefined };
  }
  const start = since ?? now;

  return { alpha: redEdgeAlpha(now - start), since: start };
}

/**
 * Where a thrusting ship that left its last flame at from and is now at to
 * leaves its next flames, every TRAIL_SPACING along the way, and where the
 * last one is: the rest of the way counts toward the next frame's (#605).
 */
export function trailFlames(from: Point, to: Point): { flames: Point[]; last: Point } {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  if (d > TRAIL_MAX_GAP) {
    return { flames: [], last: to };
  }
  const flames: Point[] = [];
  for (let along = TRAIL_SPACING; along <= d; along += TRAIL_SPACING) {
    flames.push({ x: from.x + ((to.x - from.x) * along) / d, y: from.y + ((to.y - from.y) * along) / d });
  }

  return { flames, last: flames.at(-1) ?? from };
}
