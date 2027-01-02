import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Babble } from './babble.ts';
import type { CaptainLine } from './captains.ts';
import { CaptainTalk, type Busy, type Talking } from './captaintalk.ts';
import * as tuning from './tuning.ts';
import { CAPTAIN_LAST_WAIT_MS, CAPTAIN_READ_MS, CAPTAIN_WAIT_MS, MISSION_BANNER_MS } from './tuning.ts';

const line = (over: Partial<CaptainLine> = {}): CaptainLine => ({ who: 'Somebody', text: 'Ha ha ha', fleet: 'klaed', row: 0, mood: 'normal', pitch: 1, last: false, ...over });
const said: Babble = {
  sounds: [0, 0.5, 1].map((at, clip) => ({ at, clip, rate: 1 })),
  letters: [
    { at: 0, end: 2 },
    { at: 0.5, end: 5 },
    { at: 1, end: 8 },
  ],
  seconds: 1.5,
};
const FREE: Busy = { covered: false, news: false };
const NEWS: Busy = { covered: false, news: true };
const COVERED: Busy = { covered: true, news: false };
const step = (talk: CaptainTalk, now: number, busy = FREE): Talking | undefined => talk.step(now, busy).shown;
/** The sounds handed over at now, as [clip, delay in ms]. */
const sounds = (talk: CaptainTalk, now: number, busy = FREE): number[][] => talk.step(now, busy).sounds.map((s) => [s.clip, Math.round(s.delay * 1000)]);
/** When the line has been read. */
const OVER = 1500 + CAPTAIN_READ_MS;

test('a line shows its letters with the babble, and goes a while after the last one', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 1000, 0);
  assert.equal(step(talk, 1000)?.letters, 2);
  assert.equal(step(talk, 1499)?.letters, 2);
  assert.equal(step(talk, 1500)?.letters, 5);
  assert.equal(step(talk, 2500)?.letters, 8);
  assert.equal(step(talk, 1000 + OVER - 1)?.letters, 8);
  assert.equal(step(talk, 1000 + OVER), undefined);
});

test('a line waits while something else is on the screen, and is not cut off by it later', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  assert.equal(step(talk, 5000, NEWS), undefined);
  assert.equal(step(talk, 5016)?.letters, 2, 'from its start');
  assert.equal(step(talk, 6016, NEWS)?.letters, 8);
});

test('a line that waited too long is dropped, the last words later than the others', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  assert.equal(step(talk, CAPTAIN_WAIT_MS + 1), undefined);
  talk.say(line({ last: true }), said, 0, 0);
  assert.notEqual(step(talk, CAPTAIN_WAIT_MS + 1), undefined);
  talk.clear();
  talk.say(line({ last: true }), said, 0, 0);
  assert.equal(step(talk, CAPTAIN_LAST_WAIT_MS + 1), undefined);
});

test('last words outlast the news of a fall: three texts in a row, the first as long as any', () => {
  const longest = Math.max(...Object.entries(tuning).map(([name, value]) => (name.endsWith('_BANNER_MS') ? Number(value) : 0)));
  assert.ok(longest >= MISSION_BANNER_MS);
  // The frames between two texts take a little time too.
  const news = longest + 2 * MISSION_BANNER_MS + 1000;
  const talk = new CaptainTalk();
  talk.say(line({ last: true }), said, 0, 0);
  assert.equal(step(talk, news, NEWS), undefined);
  assert.notEqual(step(talk, news + 16), undefined);
});

test('the next line takes the place of a waiting one and of the one showing', () => {
  const talk = new CaptainTalk();
  talk.say(line({ text: 'first' }), said, 0, 0);
  assert.equal(step(talk, 0, NEWS), undefined);
  talk.say(line({ text: 'second' }), said, 100, 0);
  assert.equal(step(talk, 116)?.line.text, 'second');
  talk.say(line({ text: 'third' }), said, 500, 0);
  const third = talk.step(516, FREE);
  assert.deepEqual(third.shown, { line: line({ text: 'third' }), letters: 2 });
  assert.deepEqual(third.sounds.map((s) => s.clip), [0], 'its own babble, from the start');
  talk.say(line({ text: 'fourth' }), said, 600, 0);
  assert.equal(step(talk, 600, NEWS), undefined, 'also when it has to wait itself');
});

test('of two lines in one frame the nearest captain is heard, but last words come first', () => {
  const near = { text: 'near' };
  const far = { text: 'far' };
  for (const [name, lines, want] of [
    ['near, then far', [[near, 100], [far, 500]], 'near'],
    ['far, then near', [[far, 500], [near, 100]], 'near'],
    ['last words from afar, then another line', [[{ ...far, last: true }, 500], [near, 100]], 'far'],
    ['a line, then last words from afar', [[near, 100], [{ ...far, last: true }, 500]], 'far'],
    ['two bosses fall', [[{ ...far, last: true }, 500], [{ ...near, last: true }, 100]], 'near'],
  ] as const) {
    const talk = new CaptainTalk();
    for (const [over, distance] of lines) {
      talk.say(line(over), said, 0, distance);
    }
    assert.equal(step(talk, 0)?.line.text, want, name);
  }
});

test('last words count as said until they were read or dropped', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  step(talk, 0);
  assert.equal(talk.lastWords, false);
  talk.say(line({ last: true }), said, 10, 0);
  assert.equal(talk.lastWords, true, 'waiting');
  step(talk, 10);
  assert.equal(talk.lastWords, true, 'showing');
  step(talk, 10 + OVER);
  assert.equal(talk.lastWords, false, 'read');
  talk.say(line({ last: true }), said, 0, 0);
  step(talk, CAPTAIN_LAST_WAIT_MS + 1, NEWS);
  assert.equal(talk.lastWords, false, 'dropped');
});

test('each sound is handed over once, a little early, with the time left until it starts', () => {
  const talk = new CaptainTalk();
  assert.deepEqual(sounds(talk, 0), []);
  talk.say(line(), said, 0, 0);
  assert.deepEqual(sounds(talk, 0), [[0, 0]]);
  assert.deepEqual(sounds(talk, 16), []);
  assert.deepEqual(sounds(talk, 400), [[1, 100]]);
  assert.deepEqual(sounds(talk, 1400), [], 'a sound missed by much is left out');
  assert.deepEqual(sounds(talk, 1450), [], 'and not made up for');
});

test('every syllable of a line sounds at a smooth 60 frames a second', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  let n = 0;
  for (let now = 0; now < OVER; now += 16) {
    n += sounds(talk, now).length;
  }
  assert.equal(n, said.sounds.length);
});

test('under a screen the babble stops, and the line goes on from where its time is', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  talk.step(0, FREE);
  const under = talk.step(300, COVERED);
  assert.equal(under.stopped, 'klaed');
  assert.deepEqual(under.sounds, []);
  assert.deepEqual(talk.step(500, COVERED), { shown: { line: line(), letters: 5 }, stopped: undefined, sounds: [] });
  assert.deepEqual(talk.step(900, FREE).sounds.map((s) => s.clip), [2], 'not the second, which was due under the screen');
});

test('the babble stops with its line: for a new one, and when the player turns the captains off', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0, 0);
  assert.equal(talk.step(0, FREE).stopped, undefined);
  talk.say(line({ text: 'next', fleet: 'nairan' }), said, 300, 0);
  assert.equal(talk.step(316, FREE).stopped, 'klaed');
  assert.equal(talk.step(332, FREE).stopped, undefined, 'once');
  talk.clear();
  assert.deepEqual(talk.step(348, FREE), { shown: undefined, stopped: 'nairan', sounds: [] });
});

test('lines minutes apart did not come together, also when no frame was between them, as in a hidden tab', () => {
  const talk = new CaptainTalk();
  talk.say(line({ text: 'old', last: true }), said, 0, 100);
  talk.say(line({ text: 'new' }), said, 120_000, 500);
  assert.equal(step(talk, 120_016)?.line.text, 'new');
});
