import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create } from '@bufbuild/protobuf';

import { SquadronsSchema } from './gen/voidmarch/v1/messages_pb.js';
import { moveNotice, pickFirst, squadronChoices } from './squadrons.ts';

const member = (name: string) => ({ playerId: name, name });

const list = create(SquadronsSchema, {
  nextName: 'Epsilon',
  squadrons: [
    { name: 'Alpha', members: [member('Sanne'), member('Mo')] },
    { name: 'Beta', members: [member('Ana')] },
    { name: 'Gamma', members: [member('A'), member('B'), member('C'), member('D')] },
    { name: 'Delta', members: [member('Kees')] },
  ],
});

test('squadrons with room are choices, and full ones are only named', () => {
  const { choices, full } = squadronChoices(list);
  assert.deepEqual(
    choices.map((c) => c.name),
    ['Alpha', 'Beta', 'Delta'],
  );
  assert.deepEqual(full, ['Gamma']);
});

test('each choice shows its seats and what joining means', () => {
  const [alpha, beta, delta] = squadronChoices(list).choices;
  assert.deepEqual([alpha?.seats, alpha?.note], ['■■□□', '2 seats free']);
  assert.deepEqual([beta?.seats, beta?.note], ['■□□□', '3 seats free']);
  assert.deepEqual([delta?.seats, delta?.note], ['■□□□', '3 seats free']);
  assert.ok(alpha !== undefined);
  assert.deepEqual(alpha.players, ['Sanne', 'Mo']);
});

test('the pick is the squadron flown last, else the first', () => {
  const { choices } = squadronChoices(list);
  assert.equal(pickFirst(choices, 'Delta'), 'Delta');
  assert.equal(pickFirst(choices, 'Gamma'), 'Alpha', 'Gamma is full');
  assert.equal(pickFirst(choices, undefined), 'Alpha');
  assert.equal(pickFirst([], 'Alpha'), undefined);
});

test('reopened in a squadron, it is listed as current, even full of players', () => {
  const { choices, full } = squadronChoices(list, 'Gamma');
  assert.deepEqual(
    choices.map((c) => [c.name, c.current]),
    [
      ['Alpha', false],
      ['Beta', false],
      ['Gamma', true],
      ['Delta', false],
    ],
  );
  assert.deepEqual(full, []);
  const gamma = choices.find((c) => c.name === 'Gamma');
  assert.deepEqual([gamma?.seats, gamma?.note], ['■■■■', 'your squadron']);
  assert.equal(pickFirst(choices, 'Gamma'), 'Gamma', 'Enter stays');
});

test('a squadron with room is current too, and the others are not', () => {
  const { choices } = squadronChoices(list, 'Beta');
  assert.deepEqual(
    choices.filter((c) => c.current).map((c) => c.note),
    ['your squadron'],
  );
  assert.equal(choices.find((c) => c.name === 'Alpha')?.note, '2 seats free');
});

test('a move says where to', () => {
  const move = { name: 'Beta', started: false };
  assert.equal(moveNotice(move), 'Moved to Beta');
  assert.equal(moveNotice({ ...move, started: true }), 'Started squadron Beta');
});
