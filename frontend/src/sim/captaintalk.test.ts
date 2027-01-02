import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Babble } from './babble.ts';
import type { CaptainLine } from './captains.ts';
import { CaptainTalk } from './captaintalk.ts';
import { CAPTAIN_LAST_WAIT_MS, CAPTAIN_READ_MS, CAPTAIN_WAIT_MS } from './tuning.ts';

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
/** When the line has been read. */
const OVER = 1500 + CAPTAIN_READ_MS;

test('a line shows its letters with the babble, and goes a while after the last one', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 1000);
  assert.equal(talk.step(1000, false)?.letters, 2);
  assert.equal(talk.step(1499, false)?.letters, 2);
  assert.equal(talk.step(1500, false)?.letters, 5);
  assert.equal(talk.step(2500, false)?.letters, 8);
  assert.equal(talk.step(1000 + OVER - 1, false)?.letters, 8);
  assert.equal(talk.step(1000 + OVER, false), undefined);
});

test('a line waits while something else is on the screen, and is not cut off by it later', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0);
  assert.equal(talk.step(5000, true), undefined);
  assert.equal(talk.step(5016, false)?.letters, 2, 'from its start');
  assert.equal(talk.step(6016, true)?.letters, 8);
});

test('a line that waited too long is dropped, the last words later than the others', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0);
  assert.equal(talk.step(CAPTAIN_WAIT_MS + 1, false), undefined);
  talk.say(line({ last: true }), said, 0);
  assert.notEqual(talk.step(CAPTAIN_WAIT_MS + 1, false), undefined);
  talk.clear();
  talk.say(line({ last: true }), said, 0);
  assert.equal(talk.step(CAPTAIN_LAST_WAIT_MS + 1, false), undefined);
});

test('the next line takes the place of a waiting one, and waits for the one showing', () => {
  const talk = new CaptainTalk();
  talk.say(line({ text: 'first' }), said, 0);
  talk.say(line({ text: 'second' }), said, 1);
  assert.equal(talk.step(2, false)?.line.text, 'second');
  talk.say(line({ text: 'third' }), said, 3);
  assert.equal(talk.step(4, false)?.line.text, 'second');
  assert.equal(talk.step(2 + OVER, false)?.line.text, 'third');
});

test('last words take the place of a line that is showing, from any captain', () => {
  const talk = new CaptainTalk();
  talk.say(line({ text: 'first' }), said, 0);
  talk.step(0, false);
  talk.say(line({ text: 'farewell', last: true }), said, 500);
  assert.deepEqual(talk.step(516, false), { line: line({ text: 'farewell', last: true }), letters: 2 });
});

test('last words count as said until they were read or dropped', () => {
  const talk = new CaptainTalk();
  talk.say(line(), said, 0);
  talk.step(0, false);
  assert.equal(talk.lastWords, false);
  talk.say(line({ last: true }), said, 10);
  assert.equal(talk.lastWords, true, 'waiting');
  talk.step(10, false);
  assert.equal(talk.lastWords, true, 'showing');
  talk.step(10 + OVER, false);
  assert.equal(talk.lastWords, false, 'read');
  talk.say(line({ last: true }), said, 0);
  talk.step(CAPTAIN_LAST_WAIT_MS + 1, true);
  assert.equal(talk.lastWords, false, 'dropped');
});

test('each sound is handed over once, a little early, with the time left until it starts', () => {
  const talk = new CaptainTalk();
  assert.deepEqual(talk.sounds(0), []);
  talk.say(line(), said, 0);
  talk.step(0, false);
  assert.deepEqual(
    talk.sounds(0).map((s) => [s.clip, s.delay]),
    [[0, 0]],
  );
  assert.deepEqual(talk.sounds(16), []);
  assert.deepEqual(
    talk.sounds(400).map((s) => [s.clip, Math.round(s.delay * 1000)]),
    [[1, 100]],
  );
  assert.deepEqual(talk.sounds(1400), [], 'a sound missed by much is left out');
  assert.deepEqual(talk.sounds(1450), [], 'and not made up for');
});
