import assert from 'node:assert/strict';
import { test } from 'node:test';

import { playerCard, playerCards, type PlayerVitals } from './cards.ts';
import { MAX_DAMAGE } from './rules.gen.ts';
import { MAX_CARDS } from './tuning.ts';

const player = (id: string, squadron: string, more: Partial<PlayerVitals> = {}): PlayerVitals => ({
  id,
  name: id,
  color: 0x59c8ff,
  squadron,
  damage: 0,
  shield: 3,
  strength: 3,
  revive: 0,
  ...more,
});

/** In the order they joined: Daan, Mira, Nautilus, Jo. */
const JOINED = [player('Daan', 'Beta'), player('Mira', 'Alpha'), player('Nautilus', 'Beta'), player('Jo', 'Alpha')];

const ids = (players: readonly PlayerVitals[], squadron: string): string[] => playerCards(players, squadron).map((c) => c.id);

test('only your squadmates get a card, in the order they joined (decisions 1 and 6)', () => {
  assert.deepEqual(ids(JOINED, 'Alpha'), ['Mira', 'Jo']);
  assert.deepEqual(ids(JOINED, 'Beta'), ['Daan', 'Nautilus']);
  assert.deepEqual(ids(JOINED, 'Gamma'), [], 'nobody else in your squadron');
  assert.deepEqual(ids([player('Kim', '')], ''), [], 'before you have a squadron, players without one are not your squadmates');
});

test('the cards follow the order the squadmates joined the squadron, whatever order they came in', () => {
  const joined = ['Jo', 'Mira'];
  assert.deepEqual(
    playerCards(JOINED, 'Alpha', joined).map((c) => c.id),
    ['Jo', 'Mira'],
  );
  const late = [...JOINED, player('Kim', 'Alpha')];
  assert.deepEqual(
    playerCards(late, 'Alpha', joined).map((c) => c.id),
    ['Jo', 'Mira', 'Kim'],
    'one the squadron list does not name yet comes last',
  );
});

test('a hurt squadmate keeps their place', () => {
  const hurt = JOINED.map((p) => (p.id === 'Mira' ? { ...p, damage: 2, shield: 0 } : p));
  assert.deepEqual(ids(hurt, 'Alpha'), ['Mira', 'Jo']);
});

test(`at most ${String(MAX_CARDS)} cards`, () => {
  const many = Array.from({ length: 6 }, (_, i) => player(`P${String(i)}`, 'Alpha'));
  assert.deepEqual(ids(many, 'Alpha'), ['P0', 'P1', 'P2'].slice(0, MAX_CARDS));
});

test('a card has the hull and shield as blocks, one per hit, in the player color', () => {
  const card = playerCard(player('Jo', 'Alpha', { damage: 1, shield: 1.6, strength: 2, color: 0xffa040 }));
  assert.deepEqual(card.hull, { on: MAX_DAMAGE - 1, of: MAX_DAMAGE });
  assert.deepEqual(card.shield, { on: 1, of: 2 });
  assert.equal(card.color, '#ffa040');
  assert.equal(card.portrait, 'slightDamage');
  assert.equal(card.down, false);
  assert.equal(card.revive, 0);
});

test('a shield never has more blocks than the hull, so each sits under a hull block (decision 2)', () => {
  assert.deepEqual(playerCard(player('A', '', { strength: 1, shield: 1 })).shield, { on: 1, of: 1 });
  assert.deepEqual(playerCard(player('A', '', { strength: MAX_DAMAGE + 2, shield: MAX_DAMAGE + 2 })).shield, { on: MAX_DAMAGE, of: MAX_DAMAGE });
});

test('the portrait follows the damage', () => {
  assert.deepEqual(
    [0, 1, 2, MAX_DAMAGE].map((damage) => playerCard(player('Jo', '', { damage })).portrait),
    ['fullHealth', 'slightDamage', 'damaged', 'veryDamaged'],
  );
});

test('a downed player is down, with the revive progress in whole percent (decision 3)', () => {
  const card = playerCard(player('Kim', 'Alpha', { damage: MAX_DAMAGE, shield: 0, revive: 0.604 }));
  assert.equal(card.down, true);
  assert.equal(card.revive, 60);
  assert.equal(playerCard(player('Kim', '', { damage: MAX_DAMAGE, revive: 1.2 })).revive, 100);
  assert.equal(playerCard(player('Kim', '', { damage: 1, revive: 0.5 })).revive, 0, 'no revive while up');
});

test('a recharging shield or a revive that barely moved makes the same card, so it is not drawn again', () => {
  assert.deepEqual(playerCard(player('Jo', '', { shield: 1.1 })), playerCard(player('Jo', '', { shield: 1.8 })));
  assert.deepEqual(
    playerCard(player('Kim', '', { damage: MAX_DAMAGE, revive: 0.5001 })),
    playerCard(player('Kim', '', { damage: MAX_DAMAGE, revive: 0.5002 })),
  );
});
