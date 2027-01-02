import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boxPlace, type Around } from './captainbox.ts';

const NO_CARDS = { right: 0, above: Infinity };
const desktop: Around = { gauge: { right: 412, height: 60, below: 12 }, cards: NO_CARDS, downPanel: undefined };
const phone: Around = { gauge: { right: 408, height: 54, below: 12 }, cards: NO_CARDS, downPanel: undefined };
const BIG = { width: 402, height: 77 };
const SMALL = { width: 302, height: 58 };

test("the captain's box sits beside the gauge, on the same line", () => {
  assert.deepEqual(boxPlace(desktop, BIG, 1280), { left: 440, bottom: 12, width: 402 });
});

test("on a screen without room beside it, the box sits above the gauge, clear of both thumbs", () => {
  assert.deepEqual(boxPlace(phone, SMALL, 667), { left: 198.25, bottom: 74, width: 302 });
  assert.deepEqual(boxPlace({ ...phone, gauge: { right: 200, height: 54, below: 12 } }, SMALL, 400), { left: 12, bottom: 74, width: 302 });
});

test('cards that come down to the box narrow it, and it stays out of the right thumb\'s quarter', () => {
  assert.deepEqual(boxPlace({ ...phone, cards: { right: 236, above: 150 } }, SMALL, 667), { left: 198.25, bottom: 74, width: 302 }, 'high enough');
  assert.deepEqual(boxPlace({ ...phone, cards: { right: 236, above: 100 } }, SMALL, 667), { left: 244, bottom: 74, width: 256.25 });
  assert.deepEqual(boxPlace({ ...desktop, cards: { right: 260, above: 20 } }, BIG, 1280), { left: 440, bottom: 12, width: 402 }, 'beside the gauge, no card is near');
});

test("while the ship is down, the box takes the gauge's place, left of the panel in the middle", () => {
  assert.deepEqual(boxPlace({ ...desktop, downPanel: 490 }, BIG, 1280), { left: 12, bottom: 12, width: 402 });
  assert.deepEqual(boxPlace({ ...phone, downPanel: 243 }, SMALL, 667), { left: 12, bottom: 12, width: 223 });
});
