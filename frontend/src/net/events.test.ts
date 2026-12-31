import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create } from '@bufbuild/protobuf';

import { WorldEventKind, WorldEventSchema } from '../gen/voidmarch/v1/messages_pb.js';
import { AttackReminder, EventAnnouncer, eventEndBanner, eventLine, eventStartBanner } from './events.ts';

const attack = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'D3', endsTick: 12_000 });
const distress = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 2400 });

test('the HUD line names the event and counts down', () => {
  assert.equal(eventLine(attack, 0, 20), 'D3 under attack · 10:00 to save it');
  assert.equal(eventLine(attack, 10_960, 20), 'D3 under attack · 0:52 to save it');
  assert.equal(eventLine(distress, 360, 20), 'Distress call in C4 · 1:42');
  assert.equal(eventLine(distress, 9999, 20), 'Distress call in C4 · 0:00');
  assert.equal(eventLine(undefined, 0, 20), '');
});

test('a starting event says what happens and why to go, in two lines (#606)', () => {
  assert.deepEqual(eventStartBanner(attack), ['Enemies attack sector D3!', 'Stop them, or we lose the sector.']);
  assert.deepEqual(eventStartBanner(distress), ['A ship in sector C4 needs help', 'Reward: a new part, and 1 respawn next to a friend.']);
});

test('an ending event says how it went', () => {
  assert.deepEqual(eventEndBanner(attack, true), ['Sector D3 is safe!']);
  assert.deepEqual(eventEndBanner(attack, false), ['We lost sector D3']);
  assert.deepEqual(eventEndBanner(distress, true), ['The ship in sector C4 is saved']);
  assert.deepEqual(eventEndBanner(distress, false), ['We lost the ship in sector C4']);
});

test('a page that joins while an event runs shows its start banner (#411)', () => {
  assert.deepEqual(new EventAnnouncer().joined(attack), eventStartBanner(attack));
  assert.deepEqual(new EventAnnouncer().joined(distress), eventStartBanner(distress));
  assert.equal(new EventAnnouncer().joined(undefined), undefined);
});

test('an event is announced once, through a reconnect (#411)', () => {
  const announcer = new EventAnnouncer();
  assert.deepEqual(announcer.started(attack, false), eventStartBanner(attack));
  assert.equal(announcer.joined(attack), undefined, 'a reconnect during the attack it saw start');
  assert.deepEqual(announcer.joined(distress), eventStartBanner(distress), 'a reconnect after a new event started');
  assert.equal(announcer.joined(distress), undefined, 'a second reconnect during it');
});

test('a new event is announced, and a moved end is not (#411)', () => {
  const announcer = new EventAnnouncer();
  const next = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'D3', endsTick: 30_000 });
  assert.deepEqual(announcer.joined(attack), eventStartBanner(attack));
  assert.deepEqual(announcer.started(next, false), eventStartBanner(next), 'the next attack on the same sector');
  const freed = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 900 });
  assert.equal(announcer.started(freed, true), undefined, "a distress call's new end, once its derelict is freed");
  assert.equal(announcer.joined(freed), undefined, 'a reconnect after that');
});

// The attack ends at tick 12_000; at 20 ticks a second, a minute left is tick 10_800.
const MINUTE_LEFT = 10_800;

/** The ticks at which reminder showed its banner, checking it at each of ticks. */
function shownAt(reminder: AttackReminder, event: typeof attack | undefined, ticks: number[]): number[] {
  return ticks.filter((tick) => {
    const banner = reminder.check(event, tick, 20);
    if (banner !== undefined) {
      assert.deepEqual(banner, [`1 minute left to save sector ${event?.sector ?? ''}`]);
    }

    return banner !== undefined;
  });
}

test('the warning comes back once, as an attack drops to a minute left', () => {
  const reminder = new AttackReminder();
  assert.deepEqual(shownAt(reminder, attack, [0, 6000, MINUTE_LEFT - 20, MINUTE_LEFT - 1, MINUTE_LEFT, MINUTE_LEFT + 1, 11_500, 11_999]), [
    MINUTE_LEFT,
  ]);
});

test('a frame that skips past the minute still shows it, while time is left', () => {
  assert.deepEqual(shownAt(new AttackReminder(), attack, [0, 11_000]), [11_000]);
  assert.deepEqual(shownAt(new AttackReminder(), attack, [0, 12_000]), []);
});

test('no reminder for a player who first sees the attack with a minute or less left', () => {
  assert.deepEqual(shownAt(new AttackReminder(), attack, [MINUTE_LEFT, 11_000, 11_999]), []);
  // Nor once the clock settles back across the minute.
  assert.deepEqual(shownAt(new AttackReminder(), attack, [MINUTE_LEFT, MINUTE_LEFT - 1, MINUTE_LEFT]), []);
});

test('a clock settling back across the minute does not show it twice', () => {
  assert.deepEqual(shownAt(new AttackReminder(), attack, [0, MINUTE_LEFT, MINUTE_LEFT - 1, MINUTE_LEFT, 11_000]), [MINUTE_LEFT]);
});

test('each attack gets its own reminder, and a distress call none', () => {
  const reminder = new AttackReminder();
  const next = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'E4', endsTick: 24_000 });
  assert.deepEqual(shownAt(reminder, attack, [0, 11_000]), [11_000]);
  assert.deepEqual(shownAt(reminder, undefined, [12_500]), []);
  assert.deepEqual(shownAt(reminder, next, [13_000, 23_000]), [23_000]);
  assert.deepEqual(shownAt(reminder, distress, [0, 2000]), []);
});

test('the same attack seen again, as after a reconnect, keeps its reminder', () => {
  const reminder = new AttackReminder();
  const again = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'D3', endsTick: 12_000 });
  assert.deepEqual(shownAt(reminder, attack, [0, 11_000]), [11_000]);
  assert.deepEqual(shownAt(reminder, again, [11_100]), []);

  const armed = new AttackReminder();
  assert.deepEqual(shownAt(armed, attack, [0]), []);
  assert.deepEqual(shownAt(armed, again, [11_000]), [11_000]);
});
