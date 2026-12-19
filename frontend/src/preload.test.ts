import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bootKeys } from './preload.ts';
import { LOAD_CATEGORIES, loadCategory } from './sim/loading.ts';
import { MUSIC, effectFiles, musicFiles } from './sounds.ts';
import { keys as spriteKeys, layerSheets, sheets } from './sprites.ts';

test('every key the boot scene loads has a category, so a new sheet or sound needs one', () => {
  for (const key of bootKeys()) {
    assert.notEqual(loadCategory(key), undefined, `${key} has no loading category`);
  }
});

test('the boot scene loads every sheet, pieced layer, sound effect and music track, once', () => {
  const keys = bootKeys();
  const layers = layerSheets().flatMap((layer) => [layer.key, spriteKeys.layerLayout(layer.key)]);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(new Set(keys), new Set([...[...sheets(), ...effectFiles(), ...musicFiles()].map((f) => f.key), ...layers]));
});

test('the boot scene loads the categories in the strip order', () => {
  const order = bootKeys().map((key) => LOAD_CATEGORIES.indexOf(loadCategory(key) ?? 'sounds'));
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  assert.deepEqual([...new Set(order)], [0, 1, 2, 3, 4]);
});

test('the boot scene loads the music for every place, after the effects (#469)', () => {
  const keys = bootKeys();
  for (const key of Object.values(MUSIC)) {
    assert.ok(keys.includes(key), `${key} loads before play`);
  }
  const lastEffect = Math.max(...effectFiles().map((f) => keys.indexOf(f.key)));
  assert.ok(Object.values(MUSIC).every((key) => keys.indexOf(key) > lastEffect), 'the music comes after the effects');
});
