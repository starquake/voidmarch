import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { babble, SYLLABLES, units, VOICES } from './babble.ts';
import { CAPTAIN_LINES, ENEMY_FACTIONS } from './rules.gen.ts';

const AUDIO = new URL('../../../internal/web/static/audio/captains/', import.meta.url);

/** Text's units as the recipe writes them: an onset and a vowel, or a mark for a silence. */
const ONSETS = ['', 'p', 't', 'k', 's', 'f', 'm', 'l', 'w', 'j'];
const spelled = (text: string): string =>
  units(text)
    .map((u) => (u.kind === 'syllable' ? (ONSETS[u.onset] ?? '?') + u.vowel : u.kind === 'number' ? '#' : u.seconds < 0.1 ? '' : u.seconds < 0.2 ? ',' : '.'))
    .filter((u) => u !== '')
    .join(' ');

/** Always the middle, so a line has its plain melody. */
const middle = (): number => 0.5;

test('a text is cut into syllables of a consonant and a vowel', () => {
  assert.equal(spelled('Twelve of you? I expected a challenge.'), 'te o ju . i e pe te a sa le .');
  assert.equal(spelled('You are attempt number 4,012.'), 'ju a a te mu pe #');
  assert.equal(spelled('Hm, Sh-h'), 'me , me , me');
});

test('a name in any letters is babbled too, and its letters stay whole', () => {
  assert.equal(spelled('Zoë'), 'so');
  assert.equal(spelled('Éva'), 'e fa');
  assert.equal(spelled('Юля'), 'me');
  assert.equal(units('x😀y').at(-1)?.end, 4);
});

test('the letters come in order up to the whole text, with the sounds between', () => {
  const text = 'Anna again? I kept your parking spot warm.';
  const said = babble(text, 'nairan', 1, middle);
  const ends = said.letters.map((l) => l.end);
  assert.deepEqual(ends, [...ends].sort((a, b) => a - b));
  assert.equal(ends.at(-1), text.length);
  assert.ok(said.sounds.every((s, i) => s.at >= (said.sounds[i - 1]?.at ?? 0) && s.at < said.seconds));
  assert.ok(said.sounds.every((s) => Number.isInteger(s.clip) && s.clip >= 0 && s.clip < SYLLABLES));
});

test('a question goes up at its end, a loud line goes down, and a number is three sounds', () => {
  const rates = (text: string): number[] => babble(text, 'klaed', 1, middle).sounds.map((s) => s.rate);
  const asked = rates('Who wants to fight me today?');
  const told = rates('Who wants to fight me today.');
  assert.ok((asked.at(-1) ?? 0) > (told.at(-1) ?? 0));
  assert.ok((told.at(-1) ?? 0) < (told[0] ?? 0));
  assert.equal(rates('4012').length, 3);
});

test('a higher captain plays every sound faster, and random makes it jump about', () => {
  const at = (pitch: number, random: () => number): number => babble('Silence. Finally.', 'nautolan', pitch, random).sounds[0]?.rate ?? 0;
  assert.equal(at(1.1, middle), 1.1);
  assert.ok(at(1, () => 0.999) > at(1, () => 0));
  for (const s of babble('12 and 34', 'klaed', 1, () => 0.999999).sounds) {
    assert.ok(s.clip < SYLLABLES);
  }
});

test('no line takes long to say', () => {
  for (const fleet of ENEMY_FACTIONS) {
    for (const text of CAPTAIN_LINES[fleet].flat()) {
      assert.ok(babble(text, fleet, 0.9, middle).seconds < 7, text);
    }
  }
});

test("a fleet's file is as long as its slots, so each syllable is where the babble looks for it", () => {
  for (const fleet of ENEMY_FACTIONS) {
    const ogg = readFileSync(new URL(`${fleet}.ogg`, AUDIO));
    // The last page says how many samples came before its end; Opus always counts 48,000 a second.
    const samples = Number(ogg.readBigInt64LE(ogg.lastIndexOf('OggS') + 6));
    assert.ok(Math.abs(samples / 48_000 - SYLLABLES * VOICES[fleet].slot) < 0.02, fleet);
  }
});
