/**
 * When a captain's line shows (#417, decision 7): after the news and the
 * hints, its letters with the babble, and a few seconds after the last one.
 */
import type { Babble, Sound } from './babble.ts';
import type { CaptainLine } from './captains.ts';
import { CAPTAIN_LAST_WAIT_MS, CAPTAIN_READ_MS, CAPTAIN_SOUND_AHEAD_MS, CAPTAIN_WAIT_MS } from './tuning.ts';

/** The line showing, and how many of its letters. */
export interface Talking {
  line: CaptainLine;
  letters: number;
}

/** A sound to play now, in delay seconds. */
export interface DueSound extends Sound {
  delay: number;
}

const SECOND_MS = 1000;

/** The line waiting and the one showing; times are in ms from any one clock. */
export class CaptainTalk {
  private waiting: { line: CaptainLine; babble: Babble; since: number } | undefined;
  private talking: { line: CaptainLine; babble: Babble; since: number; sounded: number } | undefined;

  /**
   * A captain said line: it shows once it may, in place of one still
   * waiting. Last words cut off a line that is showing, too.
   */
  say(line: CaptainLine, babble: Babble, now: number): void {
    if (line.last) {
      this.talking = undefined;
    }
    this.waiting = { line, babble, since: now };
  }

  /** Whether last words are showing or waiting to: the victory screen lets them finish. */
  get lastWords(): boolean {
    return this.waiting?.line.last === true || this.talking?.line.last === true;
  }

  /** Forgets the lines, when the player turns the captains off. */
  clear(): void {
    this.waiting = undefined;
    this.talking = undefined;
  }

  /**
   * The line to show now. One that waits starts unless blocked or another
   * one is showing, and is dropped once it waited too long to fit the fight.
   */
  step(now: number, blocked: boolean): Talking | undefined {
    if (this.talking !== undefined && now - this.talking.since >= this.talking.babble.seconds * SECOND_MS + CAPTAIN_READ_MS) {
      this.talking = undefined;
    }
    const { waiting } = this;
    if (waiting !== undefined) {
      if (now - waiting.since > (waiting.line.last ? CAPTAIN_LAST_WAIT_MS : CAPTAIN_WAIT_MS)) {
        this.waiting = undefined;
      } else if (!blocked && this.talking === undefined) {
        this.waiting = undefined;
        this.talking = { line: waiting.line, babble: waiting.babble, since: now, sounded: 0 };
      }
    }
    const { talking } = this;
    if (talking === undefined) {
      return undefined;
    }
    const seconds = (now - talking.since) / SECOND_MS;
    const letters = seconds >= talking.babble.seconds ? talking.line.text.length : (talking.babble.letters.findLast((l) => l.at <= seconds)?.end ?? 0);

    return { line: talking.line, letters };
  }

  /**
   * The sounds that start soon, each once, so the browser's audio clock
   * times them and not the frames. One missed by more, as in a hidden tab,
   * is left out.
   */
  sounds(now: number): DueSound[] {
    const { talking } = this;
    if (talking === undefined) {
      return [];
    }
    const seconds = (now - talking.since) / SECOND_MS;
    const ahead = CAPTAIN_SOUND_AHEAD_MS / SECOND_MS;
    const due: DueSound[] = [];
    for (let next = talking.babble.sounds[talking.sounded]; next !== undefined && next.at <= seconds + ahead; next = talking.babble.sounds[talking.sounded]) {
      talking.sounded++;
      if (next.at >= seconds - ahead) {
        due.push({ ...next, delay: Math.max(0, next.at - seconds) });
      }
    }

    return due;
  }
}
