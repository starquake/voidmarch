import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CROSSHAIR_CELLS, edgeCells } from './crosshair.ts';

test('the crosshair is a dot and four arms of four cells, with a one-cell gap', () => {
  assert.equal(CROSSHAIR_CELLS.length, 17);
  assert.ok(CROSSHAIR_CELLS.some(([x, y]) => x === 0 && y === 0));
  assert.ok(!CROSSHAIR_CELLS.some(([x, y]) => Math.abs(x) + Math.abs(y) === 1), 'the gap');
  assert.ok(CROSSHAIR_CELLS.some(([x, y]) => x === -5 && y === 0));
});

test('the edge rings every cell and covers none', () => {
  assert.deepEqual(
    edgeCells([[0, 0]]).map(([x, y]) => `${String(x)},${String(y)}`).sort(),
    ['-1,0', '0,-1', '0,1', '1,0'],
  );
  const edge = edgeCells([
    [0, 0],
    [1, 0],
  ]);
  assert.equal(edge.length, 6);
  assert.ok(!edge.some(([x, y]) => y === 0 && (x === 0 || x === 1)));
});
