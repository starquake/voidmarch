import assert from 'node:assert/strict';
import { test } from 'node:test';

import { relabel, type ShipLabel } from './label.ts';

const shown = (): ShipLabel => ({ name: 'Sanne', color: 0xff0000, squadron: 'Alpha' });

test('relabel takes a new color at once, as a player back with another color has (#584)', () => {
  const label = shown();

  assert.equal(relabel(label, { name: 'Sanne', color: 0x00ff00, squadron: 'Alpha' }), true);
  assert.deepEqual(label, { name: 'Sanne', color: 0x00ff00, squadron: 'Alpha' });
});

test('relabel takes a new squadron or name', () => {
  const label = shown();

  assert.equal(relabel(label, { name: 'Sanne', color: 0xff0000, squadron: 'Beta' }), true);
  assert.equal(label.squadron, 'Beta');
  assert.equal(relabel(label, { name: 'Noor', color: 0xff0000, squadron: 'Beta' }), true);
  assert.equal(label.name, 'Noor');
});

test('relabel leaves a label that is the same alone', () => {
  const label = shown();

  assert.equal(relabel(label, shown()), false);
  assert.deepEqual(label, shown());
});
