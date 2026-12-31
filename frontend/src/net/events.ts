import { WorldEventKind, type WorldEvent } from '../gen/voidmarch/v1/messages_pb.js';
import { ATTACK_REMINDER_SECONDS } from '../sim/tuning.ts';

/** Whole seconds between two ticks, rounded up as the HUD counts them, never below 0. */
function secondsLeft(endsTick: number, tick: number, tickRate: number): number {
  return Math.max(0, Math.ceil((endsTick - tick) / tickRate));
}

/** m:ss of the time between two ticks, never below 0:00. */
function timeLeft(endsTick: number, tick: number, tickRate: number): string {
  const seconds = secondsLeft(endsTick, tick, tickRate);

  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The HUD's line for the world event running (#102): "D3 under attack · 9:12 to save it" (#272). */
export function eventLine(event: WorldEvent | undefined, tick: number, tickRate: number): string {
  if (event === undefined) {
    return '';
  }
  const left = timeLeft(event.endsTick, tick, tickRate);

  return event.kind === WorldEventKind.ATTACK
    ? `${event.sector} under attack · ${left} to save it`
    : `Distress call in ${event.sector} · ${left}`;
}

/** The banner when a world event starts: what happens, and why to go (#606, decision 9). */
export function eventStartBanner(event: WorldEvent): string[] {
  return event.kind === WorldEventKind.ATTACK
    ? [`Enemies attack sector ${event.sector}!`, 'Stop them, or we lose the sector.']
    : [`A ship in sector ${event.sector} needs help`, 'Reward: a new part, and 1 respawn next to a friend.'];
}

/** The banner when a world event ends, won or lost. */
export function eventEndBanner(event: WorldEvent, won: boolean): string[] {
  if (event.kind === WorldEventKind.ATTACK) {
    return won ? [`Sector ${event.sector} is safe!`] : [`We lost sector ${event.sector}`];
  }

  return won ? [`The ship in sector ${event.sector} is saved`] : [`We lost the ship in sector ${event.sector}`];
}

/**
 * Which world event this page announced, so a page that joins while one runs
 * shows its start banner too (#411), and a reconnect during it doesn't again.
 */
export class EventAnnouncer {
  /** The event last announced, by kind, sector and end tick. */
  private announced: string | undefined;

  /** An event that started, or one whose end moved (ongoing); returns the banner for a new one. */
  started(event: WorldEvent, ongoing: boolean): string[] | undefined {
    this.announced = eventKey(event);

    return ongoing ? undefined : eventStartBanner(event);
  }

  /** The event running as the page joins; returns its start banner unless this page announced it already. */
  joined(event: WorldEvent | undefined): string[] | undefined {
    if (event === undefined) {
      return undefined;
    }
    const key = eventKey(event);
    if (key === this.announced) {
      return undefined;
    }
    this.announced = key;

    return eventStartBanner(event);
  }
}

function eventKey(event: WorldEvent): string {
  return `${String(event.kind)}:${event.sector}@${String(event.endsTick)}`;
}

/**
 * A last warning, as an attack's time left drops to a minute (#272):
 * once per attack, and only for a player who saw it with more time left.
 */
export class AttackReminder {
  /** The attack last checked, by sector and end tick, so a reconnect's copy of it counts as the same. */
  private attack: string | undefined;
  private armed = false;

  /** Checks the event running at tick; returns the banner the one time it's due. */
  check(event: WorldEvent | undefined, tick: number, tickRate: number): string[] | undefined {
    if (event?.kind !== WorldEventKind.ATTACK) {
      return undefined;
    }
    const seconds = secondsLeft(event.endsTick, tick, tickRate);
    const attack = `${event.sector}@${String(event.endsTick)}`;
    if (attack !== this.attack) {
      this.attack = attack;
      this.armed = seconds > ATTACK_REMINDER_SECONDS;
    }
    if (!this.armed || seconds > ATTACK_REMINDER_SECONDS) {
      return undefined;
    }
    this.armed = false;

    return seconds > 0 ? [`1 minute left to save sector ${event.sector}`] : undefined;
  }
}
