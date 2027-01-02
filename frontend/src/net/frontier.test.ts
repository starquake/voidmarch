import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bannerMs, bossFellBanner, RaidAnnouncer, raidBanner, raidEndedBanner, ringOpenedBy, ringsClosedBanner } from './frontier.ts';
import { MISSION_BANNER_MS, STORY_BANNER_MS } from '../sim/tuning.ts';

test('the fall is announced with what it opened and the part won', () => {
  assert.deepEqual(bossFellBanner('dreadnought', 'klaed', 'Mega Zapper'), [
    "The Kla'ed Dreadnought is destroyed",
    'Ring 2 is open.',
    'The Nairan say it was always theirs. Expect a polite letter.',
    'Reward: Mega Zapper',
  ]);
  assert.deepEqual(bossFellBanner('dreadnought', 'nairan', undefined), [
    'The Nairan Dreadnought is destroyed',
    'Ring 3 is open.',
    'The Nautolan were here before the stars. You are too loud.',
  ]);
  assert.deepEqual(bossFellBanner('dreadnought', 'nautolan', undefined), ['The Nautolan Dreadnought is destroyed', 'The season is won.']);
});

test('news that introduces a fleet stays longer than the rest, to be read (#656)', () => {
  assert.equal(bannerMs(bossFellBanner('dreadnought', 'klaed', 'Mega Zapper')), STORY_BANNER_MS);
  assert.equal(bannerMs(bossFellBanner('dreadnought', 'nairan', undefined)), STORY_BANNER_MS);
  assert.equal(bannerMs(bossFellBanner('dreadnought', 'nautolan', undefined)), MISSION_BANNER_MS);
  assert.equal(bannerMs(raidBanner('klaed', 'E4')), MISSION_BANNER_MS);
});

test("a Battlecruiser's fall opens no ring, and names the part won (#94)", () => {
  assert.deepEqual(bossFellBanner('battlecruiser', 'klaed', 'Super Rockets'), ["The Kla'ed Battlecruiser is destroyed", 'Reward: Super Rockets']);
  assert.deepEqual(bossFellBanner('battlecruiser', 'klaed', undefined), ["The Kla'ed Battlecruiser is destroyed"]);
});

test("each faction's Dreadnought opens the ring beyond its own", () => {
  assert.equal(ringOpenedBy('klaed'), 2);
  assert.equal(ringOpenedBy('nairan'), 3);
});

test('only rings closing again gets a banner', () => {
  assert.deepEqual(ringsClosedBanner(3, 1), [
    'Rings 2 and 3 have closed',
    'Ring 1 has fewer than 4 cleared sectors now. Clear them again to bring a new Dreadnought.',
  ]);
  assert.match(ringsClosedBanner(2, 1)?.[0] ?? '', /^Ring 2 has closed/);
  assert.match(ringsClosedBanner(3, 2)?.[1] ?? '', /^Ring 2 has fewer than 4/);
  assert.equal(ringsClosedBanner(0, 1), undefined, 'the first frontier heard');
  assert.equal(ringsClosedBanner(1, 3), undefined, 'rings opening');
  assert.equal(ringsClosedBanner(1, 1), undefined, 'a sector opening on its own');
});

test('a raid is announced with where it raids, but not how to end it', () => {
  assert.deepEqual(raidBanner('klaed', 'E4'), ["The Kla'ed Dreadnought is coming", 'It attacks sector E4.']);
  assert.deepEqual(raidBanner('nairan', 'B3'), ['The Nairan Dreadnought is coming', 'It attacks sector B3.']);
});

test("a raid's warning is announced once, though a reconnect during it sends it again", () => {
  const announcer = new RaidAnnouncer();

  assert.deepEqual(announcer.warned('klaed', 'E4', 101), raidBanner('klaed', 'E4'));
  assert.equal(announcer.warned('klaed', 'E4', 101), undefined);
  assert.deepEqual(announcer.warned('klaed', 'E4', 900), raidBanner('klaed', 'E4'), 'a later raid on the same sector');
  assert.deepEqual(announcer.warned('klaed', 'D5', 900), raidBanner('klaed', 'D5'), 'another sector');
  assert.deepEqual(announcer.warned('nairan', 'D5', 900), raidBanner('nairan', 'D5'), 'another faction');
});

test("a raid's end says whether it was driven off, and the part won", () => {
  assert.deepEqual(raidEndedBanner('nairan', true, 'Super Rockets'), [
    'We drove the Nairan Dreadnought away',
    'Its damage stays.',
    'Reward: Super Rockets',
  ]);
  assert.deepEqual(raidEndedBanner('klaed', true, undefined), ["We drove the Kla'ed Dreadnought away", 'Its damage stays.']);
  assert.deepEqual(raidEndedBanner('klaed', false, undefined), ["The Kla'ed Dreadnought flew away"]);
});
