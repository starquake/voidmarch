import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PICKUP_GLOW_DISTANCE, PICKUP_GLOW_QUALITY } from './sim/tuning.ts';
import { warmUpDraws } from './warmup.ts';

const batches = (texturesPerBatch: number): number[] =>
  warmUpDraws(texturesPerBatch).flatMap((d) => (d.kind === 'batch' ? [d.textures] : []));

test('the boot draws a batch of each texture count, up to what the GPU batches', () => {
  assert.deepEqual(batches(16), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  assert.deepEqual(batches(8), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('a phone that batches one texture at a time, or a limit below one, still draws one batch', () => {
  assert.deepEqual(batches(1), [1]);
  assert.deepEqual(batches(0), [1]);
});

test("the boot draws the pickups' glow at the quality and distance they wear it", () => {
  const glows = warmUpDraws(16).filter((d) => d.kind === 'glow');
  assert.deepEqual(glows, [{ kind: 'glow', quality: PICKUP_GLOW_QUALITY, distance: PICKUP_GLOW_DISTANCE }]);
});
