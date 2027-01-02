import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeOption, moveSelection, OPTION_IDS, optionRows, slideOption, snapVolume, stepOption, type OptionId, type Options } from './options.ts';

const OPTIONS: Options = {
  sound: 100,
  music: 100,
  controls: 'screen',
  snapRotation: false,
  effects: { picked: true, auto: true },
  fpsCap: false,
  resolution: { picked: 'full', auto: 'full' },
  pixelPerfect: true,
  mouseLock: true,
  hints: true,
  taunts: true,
};

test('the rows list all eleven options, with their values as text', () => {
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
      'Hints: on',
      'Boss taunts: on',
    ],
  );
  const changed = OPTION_IDS.reduce(changeOption, OPTIONS);
  assert.deepEqual(
    optionRows(changed).map((r) => r.value),
    ['95%', '95%', 'ship-relative', '16 directions', 'off', 'capped at 60', 'low', 'off', 'free', 'off', 'off'],
  );
});

const VOLUMES: readonly OptionId[] = ['sound', 'music'];

/** The options Auto can choose, with three values each (#601). */
const AUTO_OPTIONS: readonly OptionId[] = ['effects', 'resolution'];

test('Effects and Resolution show what Auto does now (#601, decision 14)', () => {
  const values = (options: Options): string[] => optionRows(options).flatMap((row) => (AUTO_OPTIONS.includes(row.id) ? [row.value] : []));
  assert.deepEqual(values({ ...OPTIONS, effects: { picked: undefined, auto: true }, resolution: { picked: undefined, auto: 'full' } }), ['auto (on)', 'auto (full)']);
  assert.deepEqual(values({ ...OPTIONS, effects: { picked: undefined, auto: false }, resolution: { picked: undefined, auto: 'low' } }), ['auto (off)', 'auto (low)']);
  assert.deepEqual(values({ ...OPTIONS, effects: { picked: false, auto: false }, resolution: { picked: 'low', auto: 'low' } }), ['off', 'low']);
});

test('Effects and Resolution go from Auto to each value and back to Auto (#601)', () => {
  for (const id of AUTO_OPTIONS) {
    const seen: string[] = [];
    let options: Options = { ...OPTIONS, effects: { picked: undefined, auto: true }, resolution: { picked: undefined, auto: 'full' } };
    for (let i = 0; i < 4; i++) {
      seen.push(optionRows(options).find((row) => row.id === id)?.value ?? '');
      options = changeOption(options, id);
    }
    assert.deepEqual(seen, id === 'effects' ? ['auto (on)', 'on', 'off', 'auto (on)'] : ['auto (full)', 'full', 'low', 'auto (full)'], id);
  }
});

/** The volumes in steps of 5% (#438), from 100 down to 5. */
const STEPS_DOWN = Array.from({ length: 20 }, (_, i) => 100 - 5 * i);

test('changing an option turns it to its next value, and back', () => {
  for (const id of OPTION_IDS.filter((option) => !VOLUMES.includes(option))) {
    const once = changeOption(OPTIONS, id);
    assert.notDeepEqual(once[id], OPTIONS[id], id);
    assert.deepEqual({ ...once, [id]: OPTIONS[id] }, OPTIONS, `only ${id} changes`);
    const back = AUTO_OPTIONS.includes(id) ? changeOption(changeOption(once, id), id) : changeOption(once, id);
    assert.deepEqual(back, OPTIONS, `${id} comes back`);
  }
});

test('Enter or Space steps a volume down to off, then back to 100% (#437)', () => {
  for (const id of VOLUMES) {
    const seen: string[] = [];
    let options = OPTIONS;
    for (let i = 0; i < 22; i++) {
      seen.push(optionRows(options).find((row) => row.id === id)?.value ?? '');
      const next = changeOption(options, id);
      assert.deepEqual({ ...next, [id]: options[id] }, options, `only ${id} changes`);
      options = next;
    }
    assert.deepEqual(seen, [...STEPS_DOWN.map((volume) => `${String(volume)}%`), 'off', '100%'], id);
  }
});

test('the arrows raise and lower a volume, stopping at 100% and at off (#437)', () => {
  for (const id of VOLUMES) {
    let options = OPTIONS;
    const down: unknown[] = [];
    for (let i = 0; i < 21; i++) {
      options = stepOption(options, id, -1);
      down.push(options[id]);
    }
    assert.deepEqual(down, [...STEPS_DOWN.slice(1), 0, 0], `${id} lowers to off and stays`);
    const up: unknown[] = [];
    for (let i = 0; i < 21; i++) {
      options = stepOption(options, id, 1);
      up.push(options[id]);
    }
    assert.deepEqual(up, [...STEPS_DOWN.toReversed(), 100], `${id} raises to 100% and stays`);
    assert.deepEqual({ ...options, [id]: OPTIONS[id] }, OPTIONS, `only ${id} changes`);
  }
});

test('the arrows change the two-way options as a click does', () => {
  for (const id of OPTION_IDS.filter((option) => !VOLUMES.includes(option) && !AUTO_OPTIONS.includes(option))) {
    assert.deepEqual(stepOption(OPTIONS, id, 1), changeOption(OPTIONS, id), `${id} right`);
    assert.deepEqual(stepOption(OPTIONS, id, -1), changeOption(OPTIONS, id), `${id} left`);
  }
});

test('on Effects and Resolution the right arrow goes on as a click does, and the left goes back (#601)', () => {
  for (const id of AUTO_OPTIONS) {
    const right: string[] = [];
    const left: string[] = [];
    let forward: Options = { ...OPTIONS, effects: { picked: undefined, auto: true }, resolution: { picked: undefined, auto: 'full' } };
    let back = forward;
    for (let i = 0; i < 4; i++) {
      right.push(optionRows(forward).find((row) => row.id === id)?.value ?? '');
      left.push(optionRows(back).find((row) => row.id === id)?.value ?? '');
      assert.deepEqual(stepOption(forward, id, 1), changeOption(forward, id), id);
      forward = stepOption(forward, id, 1);
      back = stepOption(back, id, -1);
    }
    assert.deepEqual(right, id === 'effects' ? ['auto (on)', 'on', 'off', 'auto (on)'] : ['auto (full)', 'full', 'low', 'auto (full)'], id);
    assert.deepEqual(left, id === 'effects' ? ['auto (on)', 'off', 'on', 'auto (on)'] : ['auto (full)', 'low', 'full', 'auto (full)'], id);
  }
});

test('a volume off its steps moves to the next step each way', () => {
  const between = { ...OPTIONS, sound: 63 };
  assert.equal(changeOption(between, 'sound').sound, 60);
  assert.equal(stepOption(between, 'sound', -1).sound, 60);
  assert.equal(stepOption(between, 'sound', 1).sound, 65);
  assert.equal(stepOption({ ...OPTIONS, music: 150 }, 'music', 1).music, 100);
  assert.equal(stepOption({ ...OPTIONS, music: -20 }, 'music', -1).music, 0);
  assert.equal(changeOption({ ...OPTIONS, music: -20 }, 'music').music, 100);
});

test('a volume snaps to the nearest step within 0 to 100', () => {
  assert.deepEqual([100, 70, 0, 62, 63, 150, -5, 2].map(snapVolume), [100, 70, 0, 60, 65, 100, 0, 0]);
});

test('every volume saved in steps of 10% keeps its value (#438)', () => {
  const tens = Array.from({ length: 11 }, (_, i) => 10 * i);
  assert.deepEqual(tens.map(snapVolume), tens);
});

test('the volume rows carry their percent for the slider, and the others none (#438)', () => {
  const rows = optionRows({ ...OPTIONS, sound: 0, music: 35 });
  assert.deepEqual(
    rows.map((row) => row.volume),
    [0, 35, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined],
  );
  assert.equal(rows[0]?.value, 'off');
  assert.ok(rows.slice(2).every((row) => !('volume' in row)), 'no volume key on the other rows');
});

test('the slider sets a volume to its nearest step, and leaves the other options alone (#438)', () => {
  for (const id of VOLUMES) {
    const slid = slideOption(OPTIONS, id, 42);
    assert.equal(slid[id], 40, id);
    assert.deepEqual({ ...slid, [id]: OPTIONS[id] }, OPTIONS, `only ${id} changes`);
    assert.equal(slideOption(OPTIONS, id, 0)[id], 0, `${id} slides to off`);
    assert.equal(slideOption(OPTIONS, id, 120)[id], 100, `${id} stops at 100%`);
  }
  for (const id of OPTION_IDS.filter((option) => !VOLUMES.includes(option))) {
    assert.deepEqual(slideOption(OPTIONS, id, 50), OPTIONS, id);
  }
});

test('the selection wraps round the rows', () => {
  assert.equal(moveSelection(0, 1, 7), 1);
  assert.equal(moveSelection(6, 1, 7), 0);
  assert.equal(moveSelection(0, -1, 7), 6);
  assert.equal(moveSelection(3, 0, 0), 0);
});
