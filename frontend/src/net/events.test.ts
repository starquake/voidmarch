import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create } from '@bufbuild/protobuf';

import { WorldEventKind, WorldEventSchema } from '../gen/voidmarch/v1/messages_pb.js';
import { AttackReminder, EventAnnouncer, eventArrow, eventEndBanner, eventLine, eventStartBanner } from './events.ts';
import { EVENT_COLOR, HELP_COLOR, JOIN_EVENT_WAIT_MS } from '../sim/tuning.ts';

const attack = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'D3', endsTick: 12_000 });
const distress = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 2400 });

test('the HUD line names the event and counts down', () => {
  assert.equal(eventLine(attack, 0, 20), 'D3 under attack · 10:00 to save it');
  assert.equal(eventLine(attack, 10_960, 20), 'D3 under attack · 0:52 to save it');
  assert.equal(eventLine(distress, 360, 20), 'Ship needs help in C4 · 1:42');
  assert.equal(eventLine(distress, 9999, 20), 'Ship needs help in C4 · 0:00');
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

/** An announcer that joined some time ago, its wait after the join over. */
function joinedLongAgo(): EventAnnouncer {
  const announcer = new EventAnnouncer();
  announcer.joined(undefined);
  announcer.step(JOIN_EVENT_WAIT_MS, undefined);

  return announcer;
}

test('an event running at the join waits JOIN_EVENT_WAIT_MS of play, news and arrow, so the mission comes first (#606, decision 8)', () => {
  const announcer = new EventAnnouncer();
  assert.equal(announcer.joined(attack), undefined, 'no news at the join');
  assert.equal(announcer.holding, true, 'nor its arrow');
  assert.equal(announcer.step(JOIN_EVENT_WAIT_MS - 1, attack), undefined);
  assert.equal(announcer.holding, true);
  assert.deepEqual(announcer.step(1, attack), eventStartBanner(attack), 'then its news, once');
  assert.equal(announcer.holding, false);
  assert.equal(announcer.step(1000, attack), undefined);
});

test('an event that ends during the wait after the join is never announced', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(distress);
  announcer.step(JOIN_EVENT_WAIT_MS / 2, distress);
  assert.equal(announcer.step(JOIN_EVENT_WAIT_MS, undefined), undefined);
  assert.equal(announcer.holding, false);
});

test('an event that starts during the wait after the join is news at once, and ends the wait', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(distress);
  assert.deepEqual(announcer.started(attack, false), eventStartBanner(attack));
  assert.equal(announcer.holding, false);
  assert.equal(announcer.step(JOIN_EVENT_WAIT_MS, attack), undefined, 'and only once');
  assert.equal(announcer.joined(attack), undefined, 'a reconnect after it showed');
});

test('a moved end during the wait still shows the event once the wait ends', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(distress);
  const freed = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 900 });
  assert.equal(announcer.started(freed, true), undefined);
  assert.deepEqual(announcer.step(JOIN_EVENT_WAIT_MS, freed), eventStartBanner(freed));
});

test('a reconnect during the wait after the join does not start it again', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(attack);
  announcer.step(JOIN_EVENT_WAIT_MS - 1000, attack);
  assert.equal(announcer.joined(attack), undefined);
  assert.deepEqual(announcer.step(1000, attack), eventStartBanner(attack));
});

test('after the wait, a reconnect shows an event this page has not announced (#411)', () => {
  const announcer = joinedLongAgo();
  assert.deepEqual(announcer.started(attack, false), eventStartBanner(attack));
  assert.equal(announcer.joined(attack), undefined, 'a reconnect during the attack it saw start');
  assert.deepEqual(announcer.joined(distress), eventStartBanner(distress), 'a reconnect after a new event started');
  assert.equal(announcer.joined(distress), undefined, 'a second reconnect during it');
  assert.equal(announcer.holding, false, 'and the arrow shows at once');
});

test('a new event is announced, and a moved end is not (#411)', () => {
  const announcer = joinedLongAgo();
  const next = create(WorldEventSchema, { kind: WorldEventKind.ATTACK, sector: 'D3', endsTick: 30_000 });
  assert.deepEqual(announcer.joined(attack), eventStartBanner(attack));
  assert.deepEqual(announcer.started(next, false), eventStartBanner(next), 'the next attack on the same sector');
  const freed = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 900 });
  assert.equal(announcer.started(freed, true), undefined, "a distress call's new end, once its derelict is freed");
  assert.equal(announcer.joined(freed), undefined, 'a reconnect after that');
});

test('the end of an event this page never told of is no news, except a sector lost, which changes the map (#606)', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(attack);
  assert.equal(announcer.ended(attack, true), undefined, 'won during the wait after the join');
  assert.deepEqual(announcer.ended(attack, false), ['We lost sector D3']);
  assert.equal(announcer.ended(distress, true), undefined);
  assert.equal(announcer.ended(distress, false), undefined);
});

test('the end of an event this page told of is news, also after its end moved', () => {
  const announcer = joinedLongAgo();
  announcer.started(distress, false);
  announcer.started({ ...distress, endsTick: 3000 }, true);
  assert.deepEqual(announcer.ended({ ...distress, endsTick: 3000 }, true), ['The ship in sector C4 is saved']);
  const missed = joinedLongAgo();
  missed.started(distress, false);
  assert.deepEqual(missed.ended({ ...distress, endsTick: 3000 }, true), ['The ship in sector C4 is saved'], 'a moved end this page never saw');
  const late = new EventAnnouncer();
  late.joined(attack);
  late.step(JOIN_EVENT_WAIT_MS, attack);
  assert.deepEqual(late.ended(attack, true), ['Sector D3 is safe!'], 'told once the wait ended');
});

test("a mission to defend the sector under attack is the news: the attack's own never comes, also when the wait ends (#606, decision 13)", () => {
  const announcer = new EventAnnouncer();
  announcer.joined(attack);
  assert.equal(announcer.step(JOIN_EVENT_WAIT_MS, attack, true), undefined);
  assert.equal(announcer.holding, false);
  assert.equal(announcer.joined(attack), undefined, 'nor after a reconnect');
  assert.deepEqual(announcer.ended(attack, true), ['Sector D3 is safe!'], 'the mission told of it');
});

test('a mission to defend the attack running tells of it, so its arrow, its end and its last minute show during the wait too (#606)', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(attack);
  assert.equal(announcer.mayShow(attack), false, 'held back while untold');
  announcer.told(attack);
  assert.equal(announcer.holding, true, 'the wait goes on for the rest');
  assert.equal(announcer.mayShow(attack), true);
  assert.equal(announcer.mayShow(distress), false);
  assert.deepEqual(announcer.ended(attack, true), ['Sector D3 is safe!']);
  assert.equal(announcer.step(JOIN_EVENT_WAIT_MS, attack), undefined, 'its start is no news after the mission told of it');
  assert.equal(joinedLongAgo().mayShow(attack), true, 'after the wait, any attack');
});

test('the arrow of an event running at the join waits, unless this page told of it: a defender keeps it when the mission changes in the wait (#606, decision 8)', () => {
  const announcer = new EventAnnouncer();
  announcer.joined(attack);
  assert.equal(announcer.shown(attack), undefined, 'held back during the wait');
  announcer.told(attack);
  assert.equal(announcer.shown(attack), attack, 'the news of the mission to defend it told of it');
  // The squadron picks another mission: play goes on without defending, and nothing untells the attack.
  announcer.step(1000, attack, false);
  assert.equal(announcer.holding, true);
  assert.equal(announcer.shown(attack), attack, 'kept while the wait goes on');
  assert.equal(announcer.shown(undefined), undefined);
  assert.equal(joinedLongAgo().shown(distress), distress, 'after the wait, any event');
});

// The server moves a call's end to its freed ship's gone tick before the snapshot that frees it.
const freedCall = create(WorldEventSchema, { kind: WorldEventKind.DISTRESS, sector: 'C4', endsTick: 900 });

test("the guards of a call for help leaving is no news while the call's own news waits after the join (#606, decision 8)", () => {
  const announcer = new EventAnnouncer();
  announcer.joined(distress);
  announcer.started(freedCall, true);
  assert.equal(announcer.mayTellFreed(freedCall, freedCall.endsTick), false);
  announcer.step(JOIN_EVENT_WAIT_MS, freedCall);
  assert.equal(announcer.mayTellFreed(freedCall, freedCall.endsTick), true, 'once the wait is over');
});

test('the guards of a call for help leaving is news on a page that was told of the call, or whose wait a new call ended', () => {
  const told = joinedLongAgo();
  told.started(distress, false);
  told.started(freedCall, true);
  assert.equal(told.mayTellFreed(freedCall, freedCall.endsTick), true);
  const joiner = new EventAnnouncer();
  joiner.joined(attack);
  joiner.started(distress, false);
  joiner.started(freedCall, true);
  assert.equal(joiner.mayTellFreed(freedCall, freedCall.endsTick), true);
});

test("the guards of a Frigate's ship leaving is news during the wait too, since no call is about it", () => {
  const announcer = new EventAnnouncer();
  announcer.joined(distress);
  assert.equal(announcer.mayTellFreed(distress, 900), true, 'while a call for another ship is held back');
  assert.equal(announcer.mayTellFreed(attack, attack.endsTick), true, 'while an attack is held back');
  assert.equal(announcer.mayTellFreed(undefined, 900), true, 'with no event running');
});

test('an arrow says what it points at: red for an attack, light blue for a ship that needs help (#606, decisions 10 and 11)', () => {
  assert.deepEqual(eventArrow(attack), { label: 'Attack D3', color: EVENT_COLOR });
  assert.deepEqual(eventArrow(distress), { label: 'Help C4', color: HELP_COLOR });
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
