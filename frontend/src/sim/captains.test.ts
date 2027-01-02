import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CaptainMoment } from '../gen/voidmarch/v1/messages_pb.js';
import { captainLine, captainOf, captainPitch, type Spoke } from './captains.ts';
import { CAPTAIN_LINES, CAPTAINS } from './rules.gen.ts';

const spoke = (over: Partial<Spoke> = {}): Spoke => ({ captain: 2, moment: CaptainMoment.ENTER, line: 0, number: 12, playerName: '', downs: 0, traitor: 0, low: false, ...over });

/** The place of the line of fleet's moment that has part in it. */
function lineWith(fleet: keyof typeof CAPTAIN_LINES, moment: CaptainMoment, part: string): number {
  const at = CAPTAIN_LINES[fleet][moment - 1]?.findIndex((l) => l.includes(part)) ?? -1;
  assert.ok(at >= 0, `${fleet} has a line with ${part}`);

  return at;
}

test('a line has its captain, title and the real number as a word, with a capital at the start of a sentence', () => {
  const line = captainLine(spoke(), 'dreadnought');
  assert.equal(line?.who, "Ba'rrak Wa'rmokh, Breaker of Shields");
  assert.equal(line.text, 'Twelve of you? I expected a challenge.');
  assert.equal(captainLine(spoke({ line: lineWith('klaed', CaptainMoment.ENTER, 'Only {number}') }), 'dreadnought')?.text, 'Only twelve? My gunners will fight over you!');
  assert.equal(captainLine(spoke({ line: lineWith('klaed', CaptainMoment.ENTER, 'Look! {number}'), number: 2 }), 'dreadnought')?.text, 'Look! Two ships and not one plan!');
  assert.equal(captainLine(spoke({ number: 17 }), 'dreadnought')?.text, '17 of you? I expected a challenge.');
});

test("a player's name goes in as it is, and so do the count and the traitor", () => {
  const down = { moment: CaptainMoment.DOWN, playerName: '$& <b>{downs}</b>' };
  assert.equal(captainLine(spoke({ ...down, line: lineWith('klaed', CaptainMoment.DOWN, 'left the chat') }), 'dreadnought')?.text, '$& <b>{downs}</b> has left the chat.');
  assert.equal(
    captainLine(spoke({ ...down, line: lineWith('klaed', CaptainMoment.DOWN, '{downs}'), downs: 4012 }), 'dreadnought')?.text,
    '4012 ships down this season! I LOVE my job!',
  );
  assert.equal(captainLine(spoke({ line: lineWith('klaed', CaptainMoment.ENTER, 'Seen {traitor}'), traitor: 6 }), 'dreadnought')?.text, "Seen Bo'bbokh Gra'vvak? That traitor flies for the Nairan now!");
});

test('each fleet has a face, the Battlecruiser its own, and it is scared when low and crossed out when it falls', () => {
  const face = (captain: number, kind: 'dreadnought' | 'battlecruiser', over: Partial<Spoke> = {}): unknown[] => {
    const line = captainLine(spoke({ captain, ...over }), kind);

    return [line?.fleet, line?.row, line?.mood];
  };
  assert.deepEqual(face(1, 'dreadnought'), ['klaed', 0, 'normal']);
  assert.deepEqual(face(7, 'dreadnought', { moment: CaptainMoment.LOW }), ['nairan', 1, 'scared']);
  assert.deepEqual(face(11, 'dreadnought', { moment: CaptainMoment.LEAVE, low: true }), ['nautolan', 2, 'scared']);
  assert.deepEqual(face(1, 'battlecruiser', { moment: CaptainMoment.FALL, low: true }), ['klaed', 3, 'fallen']);
});

test('a captain or a line this client does not know says nothing', () => {
  assert.equal(captainOf(0), undefined);
  assert.equal(captainLine(spoke({ captain: 0 }), 'dreadnought'), undefined);
  assert.equal(captainLine(spoke({ captain: 16 }), 'dreadnought'), undefined);
  assert.equal(captainLine(spoke({ line: 99 }), 'dreadnought'), undefined);
  assert.equal(captainLine(spoke({ moment: 99 }), 'dreadnought'), undefined);
});

test("no two of a fleet's captains talk equally high, and none is far from the fleet's voice", () => {
  const seen = new Set<string>();
  CAPTAINS.forEach((captain, i) => {
    const pitch = captainPitch(i + 1);
    assert.ok(pitch >= 0.9 && pitch <= 1.1, captain.name);
    seen.add(`${captain.fleet} ${String(pitch)}`);
  });
  assert.equal(seen.size, CAPTAINS.length);
  assert.equal(captainPitch(0), 1);
});
