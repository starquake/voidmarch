import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FactionLoads } from './factionloads.ts';
import { FACTION_RETRY_FIRST_MS, FACTION_RETRY_MAX_MS } from './sim/tuning.ts';

test('a faction boot loaded is in, and what waits for it runs at once', () => {
  const loads = new FactionLoads(['klaed']);
  assert.equal(loads.idle('klaed'), false);
  let ran = 0;
  loads.whenLoaded('klaed', () => ran++);
  assert.equal(ran, 1);
});

test('a ship seen before its sheets is drawn once the last of them arrives, and only then', () => {
  const loads = new FactionLoads(['klaed']);
  const drawn: string[] = [];
  loads.whenLoaded('nairan', () => drawn.push('scout'));
  loads.whenLoaded('nairan', () => drawn.push('fighter'));
  assert.equal(loads.idle('nairan'), true);
  assert.equal(loads.start('nairan', ['nairan-scout-base', 'nairan-scout-engine']), false);
  assert.equal(loads.idle('nairan'), false, 'a load on its way is not started again');

  assert.equal(loads.fileLoaded('nairan-scout-base'), undefined);
  assert.equal(loads.fileLoaded('klaed-scout-base'), undefined, 'a key no load waits for');
  assert.deepEqual(drawn, []);
  assert.equal(loads.fileLoaded('nairan-scout-engine'), 'nairan');
  assert.deepEqual(drawn, [], 'nothing runs until the caller finishes the faction');

  loads.finish('nairan');
  assert.deepEqual(drawn, ['scout', 'fighter']);
  assert.equal(loads.idle('nairan'), false, 'a faction in is not loaded again');
  let late = 0;
  loads.whenLoaded('nairan', () => late++);
  assert.equal(late, 1, 'what waits for a faction in runs at once');
  loads.finish('nairan');
  assert.deepEqual(drawn, ['scout', 'fighter'], 'each waits once');
});

test('a load with nothing left to arrive is finished at once', () => {
  const loads = new FactionLoads([]);
  assert.equal(loads.start('nautolan', []), true);
});

test('a failed sheet drops its load, so the next need starts it again', () => {
  const loads = new FactionLoads(['klaed']);
  let ran = 0;
  loads.whenLoaded('nautolan', () => ran++);
  loads.start('nautolan', ['nautolan-bomber-base', 'nautolan-bomber-engine']);
  loads.fileFailed('nautolan-bomber-engine');
  assert.equal(loads.idle('nautolan'), true);
  assert.equal(loads.fileLoaded('nautolan-bomber-base'), undefined, 'a late file of the dropped load finishes nothing');

  loads.start('nautolan', ['nautolan-bomber-engine']);
  assert.equal(loads.fileLoaded('nautolan-bomber-engine'), 'nautolan');
  loads.finish('nautolan');
  assert.equal(ran, 1, 'what waited before the failure still runs');
});

test("one faction's files don't finish another's", () => {
  const loads = new FactionLoads([]);
  loads.start('nairan', ['nairan-a']);
  loads.start('nautolan', ['nautolan-a', 'nautolan-b']);
  loads.fileFailed('no-such-key');
  assert.equal(loads.fileLoaded('nautolan-a'), undefined);
  assert.equal(loads.fileLoaded('nairan-a'), 'nairan');
  assert.equal(loads.fileLoaded('nautolan-b'), 'nautolan');
});

test("a pass that ends with a faction's keys still missing drops its load, so the next need asks again", () => {
  const loads = new FactionLoads(['klaed']);
  let ran = 0;
  loads.whenLoaded('nairan', () => ran++);
  loads.start('nairan', ['nairan-scout-base', 'nairan-scout-engine']);
  loads.start('nautolan', ['nautolan-scout-base']);
  assert.equal(loads.fileLoaded('nautolan-scout-base'), 'nautolan');
  loads.finish('nautolan');
  loads.fileLoaded('nairan-scout-base');
  // A PNG that downloads but fails to decode never reports an error, only the pass's end.
  loads.settle();
  assert.equal(loads.idle('nairan'), true);
  assert.equal(loads.idle('nautolan'), false, 'a faction in stays in');

  loads.start('nairan', ['nairan-scout-engine']);
  assert.equal(loads.fileLoaded('nairan-scout-engine'), 'nairan');
  loads.finish('nairan');
  assert.equal(ran, 1, 'what waited before the failure still runs');
});

test('a dropped load with ships waiting is retried after a delay that doubles up to a cap, and reset once in', () => {
  const loads = new FactionLoads(['klaed']);
  loads.whenLoaded('nairan', () => undefined);
  assert.equal(loads.retryDelay('nairan'), undefined, 'not before a load fails');
  const delays: (number | undefined)[] = [];
  for (let i = 0; i < 8; i++) {
    loads.start('nairan', ['nairan-scout-base']);
    assert.equal(loads.retryDelay('nairan'), undefined, 'not while a load is on its way');
    assert.deepEqual(i % 2 === 0 ? loads.fileFailed('nairan-scout-base') : loads.settle(), ['nairan']);
    delays.push(loads.retryDelay('nairan'));
  }
  assert.deepEqual(delays, [
    FACTION_RETRY_FIRST_MS,
    FACTION_RETRY_FIRST_MS * 2,
    FACTION_RETRY_FIRST_MS * 4,
    FACTION_RETRY_FIRST_MS * 8,
    FACTION_RETRY_FIRST_MS * 16,
    FACTION_RETRY_MAX_MS,
    FACTION_RETRY_MAX_MS,
    FACTION_RETRY_MAX_MS,
  ]);

  loads.start('nairan', ['nairan-scout-base']);
  loads.fileLoaded('nairan-scout-base');
  loads.finish('nairan');
  assert.equal(loads.retryDelay('nairan'), undefined, 'not once it is in');
});

test('a dropped load with nothing waiting is not retried', () => {
  const loads = new FactionLoads(['klaed']);
  loads.start('nautolan', ['nautolan-scout-base']);
  assert.deepEqual(loads.settle(), ['nautolan']);
  assert.equal(loads.retryDelay('nautolan'), undefined);

  const stop = loads.whenLoaded('nautolan', () => undefined);
  assert.equal(loads.retryDelay('nautolan'), FACTION_RETRY_FIRST_MS);
  stop();
  assert.equal(loads.retryDelay('nautolan'), undefined, 'a ship gone before its sheets arrived waits no more');
  assert.deepEqual(loads.settle(), [], 'a pass with nothing pending drops nothing');
});
