import { WorldEventKind, type WorldEvent } from '../gen/voidmarch/v1/messages_pb.js';
import { ATTACK_REMINDER_SECONDS, EVENT_COLOR, HELP_COLOR, JOIN_EVENT_WAIT_MS } from '../sim/tuning.ts';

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
    : `Ship needs help in ${event.sector} · ${left}`;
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

/** The edge arrow toward a world event: what it is, and red for an attack or light blue for a ship that needs help (#606, decisions 10 and 11). */
export function eventArrow(event: WorldEvent): { label: string; color: number } {
  return event.kind === WorldEventKind.ATTACK ? { label: `Attack ${event.sector}`, color: EVENT_COLOR } : { label: `Help ${event.sector}`, color: HELP_COLOR };
}

/**
 * Which world event this page announced, so a page that joins while one runs
 * shows its start banner too (#411), and a reconnect during it doesn't again.
 * For JOIN_EVENT_WAIT_MS of play after the page first joins, it holds back
 * the news and the arrow of the event running then, so the mission comes
 * first (#606, decision 8). An event that starts later is news at once.
 * Once this page told of the event, as the news of a mission to defend it
 * does, its arrow, its last minute and its end show during the wait too.
 * The end of an event it never told of is no news, but a sector lost is.
 */
export class EventAnnouncer {
  /** The event last announced, by kind, sector and end tick. */
  private announced: string | undefined;
  private joinedBefore = false;
  /** The play left before an event may show. */
  private waitMs = 0;

  /** Whether the wait after the join holds the events back. */
  get holding(): boolean {
    return this.waitMs > 0;
  }

  /** An event that started, or one whose end moved (ongoing); returns the banner for a new one, which ends the wait. */
  started(event: WorldEvent, ongoing: boolean): string[] | undefined {
    if (ongoing && this.holding) {
      return undefined;
    }
    this.waitMs = 0;
    this.announced = eventKey(event);

    return ongoing ? undefined : eventStartBanner(event);
  }

  /** The event running as the page joins; returns its start banner unless this page announced it already, or the first join's wait holds it. */
  joined(event: WorldEvent | undefined): string[] | undefined {
    if (!this.joinedBefore) {
      this.joinedBefore = true;
      this.waitMs = JOIN_EVENT_WAIT_MS;
    }

    return this.holding ? undefined : this.announce(event);
  }

  /**
   * Counts ms of play during the wait; returns the banner of event, the one
   * running, as the wait ends, unless the mission is to defend it, whose own
   * news says it (#606, decision 13).
   */
  step(ms: number, event: WorldEvent | undefined, defending = false): string[] | undefined {
    if (!this.holding) {
      return undefined;
    }
    this.waitMs -= ms;
    if (this.waitMs > 0) {
      return undefined;
    }
    const banner = this.announce(event);

    return defending ? undefined : banner;
  }

  /** An event that ended; returns its end banner if this page told of it, and always for a sector lost, which changes the map (#606). */
  ended(event: WorldEvent, won: boolean): string[] | undefined {
    const lost = event.kind === WorldEventKind.ATTACK && !won;

    return this.toldOf(event) || lost ? eventEndBanner(event, won) : undefined;
  }

  /** Counts event as told: the news of a mission to defend it named it (#606). */
  told(event: WorldEvent): void {
    this.announced = eventKey(event);
  }

  /** The event whose arrow shows: event, unless the wait after the join holds it back and this page has not told of it (#606, decision 8). */
  shown(event: WorldEvent | undefined): WorldEvent | undefined {
    return this.mayShow(event) ? event : undefined;
  }

  /** Whether event's arrow and its last minute show here: once the wait is over, or once this page told of it (#606). */
  mayShow(event: WorldEvent | undefined): boolean {
    return !this.holding || (event !== undefined && this.toldOf(event));
  }

  /**
   * Whether "The guards are gone" may show for a ship just freed, gone at
   * goneTick: not while the news of its own call for help is held back (#606,
   * decision 8). A freed call ends with its ship, which tells it from a
   * Frigate's ship, whose notice always shows.
   */
  mayTellFreed(event: WorldEvent | undefined, goneTick: number): boolean {
    const called = event?.kind === WorldEventKind.DISTRESS && event.endsTick === goneTick;

    return !called || this.mayShow(event);
  }

  /** Whether this page told of event, whose end may have moved since. */
  private toldOf(event: WorldEvent): boolean {
    return this.announced?.startsWith(`${eventPlace(event)}@`) === true;
  }

  private announce(event: WorldEvent | undefined): string[] | undefined {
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
  return `${eventPlace(event)}@${String(event.endsTick)}`;
}

/** An event's kind and sector, which stay when its end moves. */
function eventPlace(event: WorldEvent): string {
  return `${String(event.kind)}:${event.sector}`;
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
