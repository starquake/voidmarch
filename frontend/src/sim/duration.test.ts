import assert from 'node:assert/strict';
import { test } from 'node:test';

import { duration } from './duration.ts';

test('a length of time reads in whole minutes, else in seconds', () => {
  assert.equal(duration(60), '1 minute');
  assert.equal(duration(120), '2 minutes');
  assert.equal(duration(45), '45 seconds');
  assert.equal(duration(90), '90 seconds');
});
