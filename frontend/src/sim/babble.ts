/**
 * The captains' babble (#417): cuts a line into syllables and says which
 * sound plays when, and which letters show by then. The sounds are one file
 * a fleet, made by tools/captain-voices.py, which has the same vowels,
 * onsets, slots and lengths.
 */
import type { EnemyFaction } from './rules.gen.ts';

const VOWELS = ['a', 'e', 'i', 'o', 'u'] as const;
type Vowel = (typeof VOWELS)[number];

/** The onsets in the files' order: the letters that make each, and the seconds of noise it starts with. */
const ONSETS = [
  { letters: '', noise: 0 },
  { letters: 'pb', noise: 0.01 },
  { letters: 'td', noise: 0.012 },
  { letters: 'kgq', noise: 0.016 },
  { letters: 'szcx', noise: 0.045 },
  { letters: 'fv', noise: 0.035 },
  { letters: 'mn', noise: 0 },
  { letters: 'lr', noise: 0 },
  { letters: 'wh', noise: 0 },
  { letters: 'jy', noise: 0 },
] as const;
/** Without a letter: no onset, the humming one for a word without a vowel, and the hard ones for a number. */
const NO_ONSET = 0;
const HUM = 6;
const HARD = [1, 2, 3, 4] as const;

/** How many syllables a fleet's file has. */
export const SYLLABLES = ONSETS.length * VOWELS.length;

/** How a fleet talks. */
export interface Voice {
  /** Seconds from one syllable's start to the next, its noise left out. */
  step: number;
  /** How much the pitch jumps about, and how far it goes from a line's start to its end, as shares. */
  spread: number;
  drop: number;
  /** Seconds of a slot in the file. */
  slot: number;
}

export const VOICES: Readonly<Record<EnemyFaction, Voice>> = {
  klaed: { step: 0.088, spread: 0.16, drop: -0.12, slot: 0.2 },
  nairan: { step: 0.092, spread: 0.24, drop: 0.1, slot: 0.2 },
  nautolan: { step: 0.16, spread: 0.07, drop: -0.18, slot: 0.4 },
};

/** The silences in seconds: after a word, a comma, the end of a sentence and a number. */
const WORD_GAP = 0.018;
const COMMA_GAP = 0.15;
const SENTENCE_GAP = 0.28;
const NUMBER_GAP = 0.02;
/** A number is this many random syllables. */
const NUMBER_SYLLABLES = 3;
/** A question goes up by this share over its last part. */
const QUESTION_RISE = 0.28;
const QUESTION_PART = 0.3;

/** A part of a line: a syllable, or a silence after it; end is where its letters end in the text. */
export type Unit =
  | { kind: 'syllable'; onset: number; vowel: Vowel; end: number }
  | { kind: 'number'; end: number }
  | { kind: 'gap'; seconds: number; end: number };

/** Letters, without their accents so é is an e; each keeps its place in the text. */
const plainLetters = (word: string): string =>
  word
    .split('')
    .map((c) => c.normalize('NFD').charAt(0).toLowerCase())
    .join('');

/** Two vowels that sound like one. */
const PAIRS: Readonly<Record<string, Vowel>> = { y: 'i', ee: 'i', ea: 'i', oo: 'u', ou: 'u', ai: 'e', ei: 'e' };

const vowelOf = (letters: string): Vowel => PAIRS[letters] ?? VOWELS.find((v) => v === letters.charAt(0)) ?? 'e';

const onsetOf = (letter: string): number =>
  letter === '' ? NO_ONSET : Math.max(NO_ONSET, ONSETS.findIndex((o) => o.letters.includes(letter)));

/** The syllables of one word that starts at `at` in the text. */
function wordUnits(word: string, at: number): Unit[] {
  const letters = plainLetters(word);
  let vowels = [...letters.matchAll(/[aeiou]+|(?<=[a-z])y/g)];
  const silent = vowels.at(-1);
  // The last e of "late" is silent, the one of "the" is not.
  if (vowels.length > 1 && silent?.[0] === 'e' && silent.index === letters.length - 1) {
    vowels = vowels.slice(0, -1);
  }
  if (vowels.length === 0) {
    return [{ kind: 'syllable', onset: HUM, vowel: 'e', end: at + word.length }];
  }
  let from = 0;

  return vowels.map((vowel, i) => {
    const consonants = letters.slice(from, vowel.index).replace(/[^a-z]/g, '');
    from = vowel.index + vowel[0].length;

    return {
      kind: 'syllable',
      onset: onsetOf(i === 0 ? consonants.charAt(0) : consonants.slice(-1)),
      vowel: vowelOf(vowel[0]),
      end: at + (i === vowels.length - 1 ? word.length : from),
    };
  });
}

/** Cuts text into its syllables and silences. */
export function units(text: string): Unit[] {
  return [...text.matchAll(/[\p{L}\p{M}']+|[^\p{L}\p{M}'\s]+/gu)].flatMap((m): Unit[] => {
    const end = m.index + m[0].length;
    const first = m[0].charAt(0);
    if (/^[\p{L}\p{M}']/u.test(m[0])) {
      return [...wordUnits(m[0], m.index), { kind: 'gap', seconds: WORD_GAP, end }];
    }
    if (/\d/.test(first)) {
      return [{ kind: 'number', end }, { kind: 'gap', seconds: NUMBER_GAP, end }];
    }

    return [{ kind: 'gap', seconds: first === ',' || first === '-' ? COMMA_GAP : SENTENCE_GAP, end }];
  });
}

/** One sound: seconds after the line's start, which syllable of the file, and how fast it plays. */
export interface Sound {
  at: number;
  clip: number;
  rate: number;
}

/** A line as it is said: its sounds, until where the text shows from when, and its length in seconds. */
export interface Babble {
  sounds: Sound[];
  letters: { at: number; end: number }[];
  seconds: number;
}

/** Text as a captain of fleet says it, pitch times as high as the fleet's voice; random gives 0 to 1. */
export function babble(text: string, fleet: EnemyFaction, pitch: number, random: () => number): Babble {
  const voice = VOICES[fleet];
  const parts = units(text);
  const count = Math.max(1, parts.filter((u) => u.kind === 'syllable').length);
  const asks = text.trimEnd().endsWith('?');
  const sounds: Sound[] = [];
  const letters: Babble['letters'] = [];
  let at = 0;
  let said = 0;
  const pick = (n: number): number => Math.min(n - 1, Math.floor(random() * n));
  const sound = (onset: number, vowel: number, melody: number): void => {
    const rate = pitch * melody * (1 + (voice.spread * (random() * 2 - 1)) / 2);
    sounds.push({ at, clip: onset * VOWELS.length + vowel, rate });
    at += (voice.step + (ONSETS[onset]?.noise ?? 0)) / rate;
  };
  for (const unit of parts) {
    letters.push({ at, end: unit.end });
    if (unit.kind === 'gap') {
      at += unit.seconds;
    } else if (unit.kind === 'number') {
      for (let i = 0; i < NUMBER_SYLLABLES; i++) {
        sound(HARD[pick(HARD.length)] ?? NO_ONSET, pick(VOWELS.length), 1);
      }
    } else {
      const through = said / count;
      said++;
      const rise = asks ? (QUESTION_RISE * Math.max(0, through - (1 - QUESTION_PART))) / QUESTION_PART : 0;
      sound(unit.onset, VOWELS.indexOf(unit.vowel), 1 + voice.drop * through + rise);
    }
  }

  return { sounds, letters, seconds: at };
}
