/**
 * The one-time hints (#410): which hint shows now, from the moments that
 * came, what the player did and what this browser saw before.
 */
import { ENGINES, SHIELDS, WEAPONS } from './rules.gen.ts';
import { ownedParts, partLabel, type PartId, type Unlocks } from './parts.ts';
import { HINT_GAP_MS, HINT_MS, HINT_READ_MS, HINT_RETURN_MS } from './tuning.ts';

/** A hint below the ship, or a new part's callout above its slot (#410); #606 has the full list. */
export type HintId =
  | 'arrow'
  | 'clear'
  | 'map'
  | 'pickup'
  | 'frontShield'
  | 'newWeapon'
  | 'newEngine'
  | 'newShield'
  | 'gun'
  | 'revive'
  | 'rescue'
  | 'respawn'
  | 'forceField'
  | 'comeBack'
  | 'parts';

export const HINT_IDS: readonly HintId[] = [
  'arrow',
  'clear',
  'map',
  'pickup',
  'frontShield',
  'newWeapon',
  'newEngine',
  'newShield',
  'gun',
  'revive',
  'rescue',
  'respawn',
  'forceField',
  'comeBack',
  'parts',
];

/** A gauge slot's kind, which a callout points at. */
export type PartKind = 'weapon' | 'engine' | 'shield';

const CALLOUTS: Readonly<Record<PartKind, { id: HintId; key: string; parts: readonly PartId[] }>> = {
  weapon: { id: 'newWeapon', key: '1', parts: WEAPONS },
  engine: { id: 'newEngine', key: '2', parts: ENGINES },
  shield: { id: 'newShield', key: '3', parts: SHIELDS },
};

/** The callout for a new part of kind. */
export function calloutFor(kind: PartKind): HintId {
  return CALLOUTS[kind].id;
}

/** The slot a callout points at, or undefined for a hint below the ship. */
export function calloutKind(id: HintId): PartKind | undefined {
  return (Object.keys(CALLOUTS) as PartKind[]).find((kind) => CALLOUTS[kind].id === id);
}

/** How the player plays: by touch, or with keys and the mouse kept in the window or free (#408). */
export type HintInput = 'touch' | 'mouseKept' | 'mouseFree';

export const HINT_INPUTS: readonly HintInput[] = ['touch', 'mouseKept', 'mouseFree'];

/** A piece of a hint's line: words, or a key drawn as a key cap. */
export type HintPiece = string | { key: string };

/** What a hint says: a callout's title, and its line. */
export interface HintText {
  title: string | undefined;
  line: readonly HintPiece[];
}

/** A hint below the ship: its id is no callout's. */
type BelowShip = Exclude<HintId, 'newWeapon' | 'newEngine' | 'newShield'>;

/** A line that is the same with keys and on touch. */
const both = (line: readonly HintPiece[]): { keys: readonly HintPiece[]; touch: readonly HintPiece[] } => ({ keys: line, touch: line });

// The words are #606's decisions 12 and 30 to 36, in simple English (decision 7).
const LINES: Readonly<Record<BelowShip, { keys: readonly HintPiece[]; touch: readonly HintPiece[]; mouseKept?: readonly HintPiece[] }>> = {
  arrow: both(['Follow the gold arrow to your mission.']),
  clear: both(['Destroy all enemies here to clear the sector.']),
  map: {
    keys: ['Press ', { key: 'M' }, ' to open the map. You can choose another mission there.'],
    touch: ['Tap the small map to open it. You can choose another mission there.'],
  },
  pickup: both(['Fly over a part to take it.']),
  frontShield: both(['Aim at the enemy. Your shield only protects the front of your ship.']),
  // A press starts a charge that always ends in a shot, and holding fires again (internal/sim/weapons.go).
  gun: both(['The Big Space Gun charges for a moment before each shot. Hold to keep firing.']),
  revive: both(['Stay next to your friend to bring them back.']),
  // Every ship that is up next to it gets the respawn (internal/game/charges.go).
  rescue: both(['Save this ship to get a respawn next to a friend. Destroy the guards, then stay next to it.']),
  respawn: {
    keys: ['You can now respawn next to a friend in your squadron. Press ', { key: 'J' }, ' when your ship is down.'],
    touch: ['You can now respawn next to a friend in your squadron. Tap Respawn beside when your ship is down.'],
  },
  // The Dreadnought wakes only once DreadnoughtWakesAt sectors of the ring are cleared (internal/sim/tuning.go).
  forceField: both(['Clear 4 sectors of this ring. Then destroy the Dreadnought to open the force field.']),
  // A Frigate with its escorts and a Battlecruiser come back (internal/game/frigate.go, battlecruiser.go).
  comeBack: both(['Most enemies you destroyed stay gone. Come back later for the rest.']),
  // The text below a part's name in its slot's list is its PART_HINTS.
  parts: {
    keys: ['Each part has its own strengths. Click a slot at the bottom left and read the text below each part.'],
    touch: ['Each part has its own strengths. Tap a slot at the bottom left and read the text below each part.'],
    mouseKept: ['Each part has its own strengths. Press ', { key: '1' }, ', ', { key: '2' }, ' or ', { key: '3' }, ' and read the text below each part.'],
  },
};

/** What a hint with two steps says once the first is done: the guards are gone, or the Dreadnought is awake (#606, decision 34). */
const SECOND_STEPS: Partial<Readonly<Record<HintId, readonly HintPiece[]>>> = {
  rescue: ['Stay next to this ship to save it. You get a respawn next to a friend.'],
  forceField: ['The Dreadnought is awake. Find it on the map and destroy it to open the force field.'],
};

/** Whether hint id has other words once its first step is done. */
export function hasSecondStep(id: HintId): boolean {
  return SECOND_STEPS[id] !== undefined;
}

/** Whether hint id says something else while the mouse is kept in the window, where a click fires. */
export function mouseMatters(id: HintId): boolean {
  return calloutKind(id) !== undefined || LINES[id as BelowShip].mouseKept !== undefined;
}

/** What hint id says to a player with input, or once its first step is done; part names a callout's new part. */
export function hintText(id: HintId, input: HintInput, part = '', secondStep = false): HintText {
  const kind = calloutKind(id);
  if (kind === undefined) {
    const second = secondStep ? SECOND_STEPS[id] : undefined;
    if (second !== undefined) {
      return { title: undefined, line: second };
    }
    const lines = LINES[id as BelowShip];

    return { title: undefined, line: input === 'touch' ? lines.touch : input === 'mouseKept' ? (lines.mouseKept ?? lines.keys) : lines.keys };
  }

  return { title: `New ${kind}: ${part}`, line: calloutLine(input, CALLOUTS[kind].key) };
}

/** How a callout says to switch: a mouse kept in the window fires on a click, so the click goes unmentioned. */
function calloutLine(input: HintInput, key: string): readonly HintPiece[] {
  switch (input) {
    case 'touch':
      return ['Tap here to switch.'];
    case 'mouseKept':
      return ['Press ', { key }, ' to switch.'];
    case 'mouseFree':
      return ['Press ', { key }, ' or click here to switch.'];
  }
}

/** A hint's words as plain text, the title on a line of its own. */
export function hintPlain(text: HintText): string {
  const line = text.line.map((piece) => (typeof piece === 'string' ? piece : piece.key)).join('');

  return text.title === undefined ? line : `${text.title}\n${line}`;
}

/** The callout a newly owned part gets: its kind's, once the player owns two of that kind, else undefined. */
export function newPartCallout(part: PartId, unlocks: Unlocks): { id: HintId; part: string } | undefined {
  for (const { id, parts } of Object.values(CALLOUTS)) {
    if (parts.includes(part)) {
      return ownedParts(parts, unlocks).length >= 2 ? { id, part: partLabel(part, unlocks.get(part) ?? 0) } : undefined;
    }
  }

  return undefined;
}

/** Whether the player owns two parts of one kind, so there is something to choose. */
export function choosesParts(unlocks: Unlocks): boolean {
  return Object.values(CALLOUTS).some(({ parts }) => ownedParts(parts, unlocks).length >= 2);
}

/**
 * Whether a hit the shield didn't absorb, as the sim says, came while the
 * shield had a whole charge (#410): then it came from a side the shield
 * doesn't cover. Below one charge the sim lets every hit through.
 */
export function hullHitPastShield(absorbed: boolean, chargesBefore: number): boolean {
  return !absorbed && chargesBefore >= 1;
}

/** Whether any of points lies in view. */
export function anyOnScreen(points: readonly { x: number; y: number }[], view: { x: number; y: number; width: number; height: number }): boolean {
  return points.some((p) => p.x >= view.x && p.x <= view.x + view.width && p.y >= view.y && p.y <= view.y + view.height);
}

/** The hints for a moment: they wait for their turn only while the moment lasts. */
const MOMENTS: ReadonlySet<HintId> = new Set(['arrow', 'clear', 'pickup', 'frontShield', 'gun', 'revive', 'rescue', 'respawn', 'forceField', 'parts']);

/** The hints that help only right then, so they skip the pause between hints and the queue (#606, decision 16; the clear's after the test of #611). */
const AT_ONCE: ReadonlySet<HintId> = new Set(['clear', 'newWeapon', 'newEngine', 'newShield', 'gun', 'forceField']);

/** What the browser keeps: whether hints are on, and the ones seen; read back, an id may be one this version doesn't know. */
export interface HintsSaved<Id extends string = HintId> {
  on: boolean;
  seen: readonly Id[];
}

/** The hint showing, and its callout's part name. */
export interface ShownHint {
  id: HintId;
  part: string;
}

/**
 * The hints waiting and the one showing (#410). One shows at a time, for
 * HINT_MS of the time it is not blocked, a callout too, and is
 * seen from then on, unless a block cut it short before HINT_RETURN_MS and
 * its moment ended. Doing what a hint says, even before it shows, makes it
 * seen too, but a callout only once it is due: before the second part, its
 * slot has nothing to switch to. A hint for a moment (a part on screen, a
 * hit, a downed ship) waits only while it is due every step: once the part
 * is gone, it has nothing left to say. What a hint says can also be over
 * while it shows, as when the downed friend left: then it goes. After a
 * hint, the next one waits HINT_GAP_MS, so they don't become a stream,
 * unless it helps only right then: a callout, the gun's, the force field's
 * and clearing the sector's (#606, decision 16), or one its moment asks for
 * at once, as the respawn's right after a save (decision 35). Of the rest,
 * the gold arrow's goes first, since it says where to fly, and the one about
 * the strengths of the parts last: it is due from the second part on, and
 * the others only for a while.
 */
export class Hints {
  private enabled: boolean;
  private readonly seenIds: Set<HintId>;
  private readonly waiting: (ShownHint & { atOnce: boolean })[] = [];
  /** The moments due since the last step. */
  private readonly lasting = new Set<HintId>();
  /** The hint showing, its time toward its limit, its time on screen, whether a block hid it since, and whether it goes once read. */
  private showing: { hint: ShownHint; ms: number; shownMs: number; hidden: boolean; goesOnceRead: boolean } | undefined;
  private visible: ShownHint | undefined;
  /** The time since the last hint went. */
  private sinceLastMs = Infinity;
  private readonly save: (saved: HintsSaved) => void;

  constructor(saved: HintsSaved<string>, save: (saved: HintsSaved) => void) {
    this.enabled = saved.on;
    this.seenIds = new Set(HINT_IDS.filter((id) => saved.seen.includes(id)));
    this.save = save;
  }

  get on(): boolean {
    return this.enabled;
  }

  get seen(): readonly HintId[] {
    return [...this.seenIds];
  }

  /** The hint the last step showed, or undefined. */
  get shown(): ShownHint | undefined {
    return this.visible;
  }

  /** Turns the hints off, or on again, which forgets every hint seen. */
  setOn(on: boolean): void {
    this.enabled = on;
    this.waiting.length = 0;
    this.showing = undefined;
    this.visible = undefined;
    this.sinceLastMs = Infinity;
    if (on) {
      this.seenIds.clear();
    }
    this.persist();
  }

  /** Hint id's moment came, or lasts: it waits for its turn, unless it was seen; atOnce, it skips the pause and the queue. */
  due(id: HintId, part = '', atOnce = false): void {
    if (!this.enabled) {
      return;
    }
    if (this.pending(id)) {
      this.lasting.add(id);
      const waits = this.waiting.find((h) => h.id === id);
      if (waits !== undefined && atOnce) {
        waits.atOnce = true;
      }

      return;
    }
    if (this.seenIds.has(id)) {
      return;
    }
    this.lasting.add(id);
    this.waiting.push({ id, part, atOnce: atOnce || AT_ONCE.has(id) });
  }

  /** The player did what hint id says: it goes, and never shows. */
  done(id: HintId): void {
    const pending = this.pending(id);
    if (calloutKind(id) !== undefined && !pending) {
      return;
    }
    if (this.seenIds.has(id) && !pending) {
      return;
    }
    const at = this.waiting.findIndex((h) => h.id === id);
    if (at >= 0) {
      this.waiting.splice(at, 1);
    }
    if (this.showing?.hint.id === id) {
      this.showing = undefined;
      this.visible = undefined;
      this.sinceLastMs = 0;
    }
    this.seenIds.add(id);
    this.persist();
  }

  /**
   * The player did what hint id says while it shows: it goes once it showed
   * HINT_READ_MS, so it never just flashes. Before it shows, it uses
   * nothing up: the hint still comes, as a shot says nothing of reading it.
   */
  doneOnceRead(id: HintId): void {
    if (this.showing?.hint.id !== id) {
      return;
    }
    if (this.showing.shownMs < HINT_READ_MS) {
      this.showing.goesOnceRead = true;

      return;
    }
    this.done(id);
  }

  /** The player did what hint id says; it goes only if it shows now, and uses nothing up before that. */
  doneIfShown(id: HintId): void {
    if (this.visible?.id === id) {
      this.done(id);
    }
  }

  /** What hint id says is over, with nothing the player did: it goes, and is not used up if it was barely seen. */
  over(id: HintId): void {
    const at = this.waiting.findIndex((h) => h.id === id);
    if (at >= 0) {
      this.waiting.splice(at, 1);
    }
    if (this.showing?.hint.id === id) {
      this.drop(this.showing);
      this.visible = undefined;
    }
  }

  /** Advances the hint showing by ms, unless blocked, and returns the hint to show now: none while blocked. */
  step(ms: number, blocked: boolean): ShownHint | undefined {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const id = this.waiting[i]?.id;
      if (id !== undefined && MOMENTS.has(id) && !this.lasting.has(id)) {
        this.waiting.splice(i, 1);
      }
    }
    const { showing } = this;
    // A moment's hint that a block hid comes back only if its moment still lasts.
    if (showing?.hidden === true && !blocked && MOMENTS.has(showing.hint.id) && !this.lasting.has(showing.hint.id)) {
      this.drop(showing);
    }
    this.lasting.clear();
    if (this.showing === undefined) {
      this.sinceLastMs += ms;
    } else {
      this.showing.ms = blocked ? Math.min(this.showing.ms, HINT_MS - HINT_RETURN_MS) : this.showing.ms + ms;
      this.showing.shownMs += blocked ? 0 : ms;
      this.showing.hidden = blocked;
      if (this.showing.ms >= HINT_MS || (this.showing.goesOnceRead && this.showing.shownMs >= HINT_READ_MS)) {
        this.showing = undefined;
        this.sinceLastMs = 0;
      }
    }
    const next = this.showing === undefined && !blocked ? this.next() : undefined;
    if (next !== undefined) {
      this.showing = { hint: next, ms: 0, shownMs: 0, hidden: false, goesOnceRead: false };
      this.seenIds.add(next.id);
      this.persist();
    }
    this.visible = blocked ? undefined : this.showing?.hint;

    return this.visible;
  }

  /** Ends the hint showing early: a later moment may bring it again if it was barely seen. */
  private drop(showing: { hint: ShownHint; shownMs: number }): void {
    if (showing.shownMs < HINT_RETURN_MS) {
      this.seenIds.delete(showing.hint.id);
      this.persist();
    } else {
      this.sinceLastMs = 0;
    }
    this.showing = undefined;
  }

  /** Takes the next hint to show: one due at once first, and any other once the pause after the last one is over: the gold arrow's before the rest, and the parts' after them. */
  private next(): ShownHint | undefined {
    const atOnce = this.waiting.findIndex((h) => h.atOnce);
    const arrow = this.waiting.findIndex((h) => h.id === 'arrow');
    const first = arrow >= 0 ? arrow : Math.max(0, this.waiting.findIndex((h) => h.id !== 'parts'));
    const at = atOnce >= 0 ? atOnce : this.sinceLastMs >= HINT_GAP_MS ? first : -1;

    const next = at < 0 ? undefined : this.waiting.splice(at, 1)[0];

    return next === undefined ? undefined : { id: next.id, part: next.part };
  }

  private pending(id: HintId): boolean {
    return this.showing?.hint.id === id || this.waiting.some((h) => h.id === id);
  }

  private persist(): void {
    this.save({ on: this.enabled, seen: [...this.seenIds] });
  }
}
