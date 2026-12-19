import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeOption, moveSelection, OPTION_IDS, optionRows, snapVolume, stepOption, type OptionId, type Options } from './options.ts';

const OPTIONS: Options = {
  sound: 100,
  music: 100,
  controls: 'screen',
  snapRotation: false,
  effects: true,
  fpsCap: false,
  lowResolution: false,
  pixelPerfect: true,
  mouseLock: true,
};

test('the rows list all nine options, with their values as text', () => {
  assert.deepEqual(
    optionRows(OPTIONS).map((r) => `${r.label}: ${r.value}`),
    [
      'Sound: 100%',
      'Music: 100%',
      'Controls: screen-relative',
      'Rotation: free',
      'Effects: on',
      'Frame rate: the display\'s own',
      'Resolution: full',
      'Pixel-perfect: on',
      'Mouse: kept in the window',
    ],
  );
  const changed = OPTION_IDS.reduce(changeOption, OPTIONS);
  assert.deepEqual(
    optionRows(changed).map((r) => r.value),
    ['90%', '90%', 'ship-relative', '16 directions', 'off', 'capped at 60', 'low', 'off', 'free'],
  );
});

const VOLUMES: readonly OptionId[] = ['sound', 'music'];

test('changing an option turns it to its next value, and back', () => {
  for (const id of OPTION_IDS.filter((option) => !VOLUMES.includes(option))) {
    const once = changeOption(OPTIONS, id);
    assert.notDeepEqual(once[id], OPTIONS[id], id);
    assert.deepEqual({ ...once, [id]: OPTIONS[id] }, OPTIONS, `only ${id} changes`);
    assert.deepEqual(changeOption(once, id), OPTIONS, `${id} comes back`);
  }
});

test('a click steps a volume down to off, then back to 100% (#437)', () => {
  for (const id of VOLUMES) {
    const seen: string[] = [];
    let options = OPTIONS;
    for (let i = 0; i < 12; i++) {
      seen.push(optionRows(options).find((row) => row.id === id)?.value ?? '');
      const next = changeOption(options, id);
      assert.deepEqual({ ...next, [id]: options[id] }, options, `only ${id} changes`);
      options = next;
    }
    assert.deepEqual(seen, ['100%', '90%', '80%', '70%', '60%', '50%', '40%', '30%', '20%', '10%', 'off', '100%'], id);
  }
});

test('the arrows raise and lower a volume, stopping at 100% and at off (#437)', () => {
  for (const id of VOLUMES) {
    let options = OPTIONS;
    const down: unknown[] = [];
    for (let i = 0; i < 11; i++) {
      options = stepOption(options, id, -1);
      down.push(options[id]);
    }
    assert.deepEqual(down, [90, 80, 70, 60, 50, 40, 30, 20, 10, 0, 0], `${id} lowers to off and stays`);
    const up: unknown[] = [];
    for (let i = 0; i < 11; i++) {
      options = stepOption(options, id, 1);
      up.push(options[id]);
    }
    assert.deepEqual(up, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 100], `${id} raises to 100% and stays`);
    assert.deepEqual({ ...options, [id]: OPTIONS[id] }, OPTIONS, `only ${id} changes`);
  }
});

test('the arrows change the other options as a click does', () => {
  for (const id of OPTION_IDS.filter((option) => !VOLUMES.includes(option))) {
    assert.deepEqual(stepOption(OPTIONS, id, 1), changeOption(OPTIONS, id), `${id} right`);
    assert.deepEqual(stepOption(OPTIONS, id, -1), changeOption(OPTIONS, id), `${id} left`);
  }
});

test('a volume off its steps moves to the next step each way', () => {
  const between = { ...OPTIONS, sound: 65 };
  assert.equal(changeOption(between, 'sound').sound, 60);
  assert.equal(stepOption(between, 'sound', -1).sound, 60);
  assert.equal(stepOption(between, 'sound', 1).sound, 70);
  assert.equal(stepOption({ ...OPTIONS, music: 150 }, 'music', 1).music, 100);
  assert.equal(stepOption({ ...OPTIONS, music: -20 }, 'music', -1).music, 0);
  assert.equal(changeOption({ ...OPTIONS, music: -20 }, 'music').music, 100);
});

test('a volume snaps to the nearest step within 0 to 100', () => {
  assert.deepEqual([100, 70, 0, 64, 65, 150, -5, 4].map(snapVolume), [100, 70, 0, 60, 70, 100, 0, 0]);
});

test('the selection wraps round the rows', () => {
  assert.equal(moveSelection(0, 1, 7), 1);
  assert.equal(moveSelection(6, 1, 7), 0);
  assert.equal(moveSelection(0, -1, 7), 6);
  assert.equal(moveSelection(3, 0, 0), 0);
});
