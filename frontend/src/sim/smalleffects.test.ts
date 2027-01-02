import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lowHull, redEdge, redEdgeAlpha, trailFlames } from './smalleffects.ts';
import { MAX_DAMAGE, RED_EDGE_MAX_ALPHA, RED_EDGE_MIN_ALPHA, RED_EDGE_PERIOD_S, TRAIL_MAX_GAP, TRAIL_SPACING } from './tuning.ts';

test('the hull is low when one more hit takes the ship down, and not once it is down', () => {
  assert.equal(lowHull(MAX_DAMAGE - 1, false), true);
  assert.equal(lowHull(MAX_DAMAGE - 2, false), false, 'healed a step');
  assert.equal(lowHull(MAX_DAMAGE, true), false, 'down');
  assert.equal(lowHull(MAX_DAMAGE - 1, true), false, 'down, whatever the hull says');
});

test('the red edge starts bright and pulses once every RED_EDGE_PERIOD_S', () => {
  assert.equal(redEdgeAlpha(0), RED_EDGE_MAX_ALPHA);
  assert.ok(Math.abs(redEdgeAlpha(RED_EDGE_PERIOD_S / 2) - RED_EDGE_MIN_ALPHA) < 1e-9);
  assert.ok(Math.abs(redEdgeAlpha(RED_EDGE_PERIOD_S) - RED_EDGE_MAX_ALPHA) < 1e-9);
  for (let s = 0; s < 2; s += 0.05) {
    const a = redEdgeAlpha(s);
    assert.ok(a >= RED_EDGE_MIN_ALPHA - 1e-9 && a <= RED_EDGE_MAX_ALPHA + 1e-9, `${String(a)} at ${String(s)} s`);
  }
});

test('a trail leaves a flame every TRAIL_SPACING along the way, whatever the frame rate', () => {
  const far = trailFlames({ x: 0, y: 0 }, { x: TRAIL_SPACING * 2.5, y: 0 });
  assert.deepEqual(far.flames, [
    { x: TRAIL_SPACING, y: 0 },
    { x: TRAIL_SPACING * 2, y: 0 },
  ]);
  assert.deepEqual(far.last, { x: TRAIL_SPACING * 2, y: 0 }, 'the rest counts toward the next flame');
  const near = trailFlames({ x: 0, y: 0 }, { x: 0, y: TRAIL_SPACING / 2 });
  assert.deepEqual(near, { flames: [], last: { x: 0, y: 0 } });
});

test('a jump further than TRAIL_MAX_GAP leaves no flames, and the trail starts again there', () => {
  const to = { x: TRAIL_MAX_GAP + 1, y: 0 };
  assert.deepEqual(trailFlames({ x: 0, y: 0 }, to), { flames: [], last: to });
});

test('the red edge shows bright as the hull gets low, and pulses from then on', () => {
  const low = MAX_DAMAGE - 1;
  const first = redEdge(low, false, 10, undefined);
  assert.deepEqual(first, { alpha: RED_EDGE_MAX_ALPHA, since: 10 });
  const half = redEdge(low, false, 10 + RED_EDGE_PERIOD_S / 2, first.since);
  assert.equal(half.since, 10);
  assert.ok(Math.abs(half.alpha - RED_EDGE_MIN_ALPHA) < 1e-9, `dimmest half a pulse on: ${String(half.alpha)}`);
});

test('the red edge goes when the hull heals a step or the ship goes down, and starts bright again', () => {
  const low = MAX_DAMAGE - 1;
  const since = redEdge(low, false, 10, undefined).since;
  assert.deepEqual(redEdge(low - 1, false, 11, since), { alpha: 0, since: undefined }, 'healed a step');
  assert.deepEqual(redEdge(MAX_DAMAGE, true, 11, since), { alpha: 0, since: undefined }, 'down');
  assert.deepEqual(redEdge(low, false, 20.5, undefined), { alpha: RED_EDGE_MAX_ALPHA, since: 20.5 }, 'low again');
});
