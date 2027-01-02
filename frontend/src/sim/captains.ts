/**
 * The bosses' captains (#417): who talks, with which words and which face.
 * The server picks a line by its number; the words are in rules.gen.ts.
 */
import type { EnemyFaction, EnemyKind } from './rules.gen.ts';
import { CAPTAIN_LINES, CAPTAINS } from './rules.gen.ts';
import { CAPTAIN_PITCH_SPREAD } from './tuning.ts';

/** A captain: their own fleet, name and title. */
export interface Captain {
  fleet: EnemyFaction;
  name: string;
  title: string;
}

/** The captain with number id, or undefined for 0 and for one this client doesn't know. */
export function captainOf(id: number): Captain | undefined {
  return CAPTAINS[id - 1];
}

/** The faces' rows in the sheet (tools/captain-faces.sh): a fleet's captains share one, and the Battlecruiser's has its own. */
const FACE_ROWS = { klaed: 0, nairan: 1, nautolan: 2, battlecruiser: 3 } as const;

/** The faces' columns: angry or calm, wide eyes, and crossed-out eyes. */
export type Mood = 'normal' | 'scared' | 'fallen';
export const MOODS: readonly Mood[] = ['normal', 'scared', 'fallen'];

/** The moments with a face of their own, as the wire's CaptainMoment. */
const MOMENT_LOW = 6;
const MOMENT_FALL = 7;

/** What the server says about a line; its CaptainSpoke. */
export interface Spoke {
  captain: number;
  moment: number;
  line: number;
  number: number;
  playerName: string;
  downs: number;
  traitor: number;
  low: boolean;
}

/** A line ready to show. */
export interface CaptainLine {
  /** "Ba'rrak Wa'rmokh, Breaker of Shields". */
  who: string;
  text: string;
  fleet: EnemyFaction;
  /** Where the face is in the sheet. */
  row: number;
  mood: Mood;
  /** How much higher than their fleet's voice this captain talks, 1 for as it is. */
  pitch: number;
  /** Whether these are the last words. */
  last: boolean;
}

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
];

const numberWord = (n: number): string => NUMBER_WORDS[n] ?? String(n);

const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Fills a line's places in; a number that starts a sentence gets a capital. */
function fill(text: string, spoke: Spoke): string {
  return text.replace(/\{(\w+)\}/g, (_match, place: string, at: number) => {
    switch (place) {
      case 'number':
        return /(^|[.!?] )$/.test(text.slice(0, at)) ? capitalized(numberWord(spoke.number)) : numberWord(spoke.number);
      case 'name':
        return spoke.playerName;
      case 'downs':
        return String(spoke.downs);
      default:
        return captainOf(spoke.traitor)?.name ?? '';
    }
  });
}

/** How high the captain with number id talks: each of a fleet's captains a little higher than the one before. */
export function captainPitch(id: number): number {
  const captain = captainOf(id);
  const fleet = CAPTAINS.filter((c) => c.fleet === captain?.fleet);
  const at = fleet.findIndex((c) => c.name === captain?.name);

  return at < 0 ? 1 : 1 + CAPTAIN_PITCH_SPREAD * ((2 * at) / (fleet.length - 1) - 1);
}

/** The line in spoke from a boss of class kind, or undefined for a captain or a line this client doesn't know. */
export function captainLine(spoke: Spoke, kind: EnemyKind): CaptainLine | undefined {
  const captain = captainOf(spoke.captain);
  const text: string | undefined = captain === undefined ? undefined : CAPTAIN_LINES[captain.fleet][spoke.moment - 1]?.[spoke.line];
  if (captain === undefined || text === undefined) {
    return undefined;
  }

  return {
    who: `${captain.name}, ${captain.title}`,
    text: fill(text, spoke),
    fleet: captain.fleet,
    row: FACE_ROWS[kind === 'battlecruiser' ? kind : captain.fleet],
    mood: spoke.moment === MOMENT_FALL ? 'fallen' : spoke.low || spoke.moment === MOMENT_LOW ? 'scared' : 'normal',
    pitch: captainPitch(spoke.captain),
    last: spoke.moment === MOMENT_FALL,
  };
}
