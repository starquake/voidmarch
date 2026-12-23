import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SeasonKills } from './kills.ts';

const row = (playerId: string, kills: number): { playerId: string; kills: number } => ({ playerId, kills });

test('the kills start from your row in the standings, and 0 without one', () => {
  const kills = new SeasonKills();
  assert.equal(kills.count, 0);
  kills.standings([row('mira', 9), row('me', 4)], 'me');
  assert.equal(kills.count, 4);
  // The server leaves out a player who has done nothing yet.
  kills.standings([row('mira', 9)], 'me');
  assert.equal(kills.count, 0);
});

test('a kill of yours adds one at once, between two standings', () => {
  const kills = new SeasonKills();
  kills.standings([row('me', 4)], 'me');
  kills.destroyed(11, 'me', 'me');
  kills.destroyed(12, 'me', 'me');
  assert.equal(kills.count, 6);
});

test("other players' kills are left out", () => {
  const kills = new SeasonKills();
  kills.standings([row('me', 4), row('mira', 9)], 'me');
  kills.destroyed(11, 'mira', 'me');
  kills.destroyed(12, '', 'me');
  assert.equal(kills.count, 4);
});

test('a kill is never counted twice', () => {
  const kills = new SeasonKills();
  kills.standings([row('me', 4)], 'me');
  kills.destroyed(11, 'me', 'me');
  kills.destroyed(11, 'me', 'me');
  assert.equal(kills.count, 5, 'the same enemy once');
  // The next standings has the kill in it already.
  kills.standings([row('me', 5)], 'me');
  assert.equal(kills.count, 5, 'not again once the standings count it');
  kills.destroyed(13, 'me', 'me');
  assert.equal(kills.count, 6);
});

test('before the player id is known, nothing is yours', () => {
  const kills = new SeasonKills();
  kills.standings([row('', 3)], undefined);
  kills.destroyed(11, '', undefined);
  assert.equal(kills.count, 0);
});
