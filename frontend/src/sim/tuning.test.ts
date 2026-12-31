import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CROSSHAIR_DEPTH, EDGE_ARROW_DEPTH, ENEMY_VOLLEY_RANGE, INTEREST_RADIUS, MAP_DEPTH, TOUCH_BUTTON_DEPTH, TOUCH_LABEL_DEPTH } from './tuning.ts';

/** The farthest an enemy moves while its weapon warns: TestWarningTravel_StaysInsideTheClientsAllowance checks it against the hub's stats. */
const WARNING_TRAVEL = 60;

test('every volley the client draws comes from an enemy the server sends it', () => {
  assert.ok(
    ENEMY_VOLLEY_RANGE + WARNING_TRAVEL < INTEREST_RADIUS,
    `ENEMY_VOLLEY_RANGE ${String(ENEMY_VOLLEY_RANGE)} + ${String(WARNING_TRAVEL)} should stay under INTEREST_RADIUS ${String(INTEREST_RADIUS)}`,
  );
});

test('the edge arrows draw over the maps, the touch buttons and their labels, and under the crosshair (#549)', () => {
  const bottomUp = [MAP_DEPTH, MAP_DEPTH + 1, TOUCH_BUTTON_DEPTH, TOUCH_LABEL_DEPTH, EDGE_ARROW_DEPTH, CROSSHAIR_DEPTH];
  assert.deepEqual(bottomUp, [...new Set(bottomUp)].sort((a, b) => a - b), 'the maps, the buttons, their labels, the edge arrows, then the crosshair');
});
