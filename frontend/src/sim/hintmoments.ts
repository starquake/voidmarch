import type { HintId } from './hints.ts';
import { MAX_DAMAGE } from './rules.gen.ts';
import { MAP_HINT_AFTER_MS } from './tuning.ts';

/** Another player's ship, as the hints look at it. */
export interface FriendShip {
  id: string;
  /** The hits it took: MAX_DAMAGE is down. */
  damage: number;
  onScreen: boolean;
  /** Whether the player's ship, up, is near enough to bring it back. */
  near: boolean;
}

/** A ship that needs help, as the hints look at it. */
export interface LostShip {
  id: number;
  /** Whether guards still hold it. */
  held: boolean;
  onScreen: boolean;
  /** How far it is from the player's ship. */
  distance: number;
}

/** What one frame of play shows and what the player did, as the hints' moments need it (#410, #606). */
export interface HintFrame {
  /** The time played so far, not counting blocks. */
  playMs: number;
  mapOpen: boolean;
  /** Whether a part the player can take lies on screen. */
  pickupOnScreen: boolean;
  /** The parts the player took so far. */
  partsCollected: number;
  /** The hits on the hull from a side the shield leaves open, so far. */
  hullHitsPastShield: number;
  /** Whether the Front Shield is fitted: the others cover more than the front. */
  frontShield: boolean;
  friends: readonly FriendShip[];
  ships: readonly LostShip[];
  /** The ships saved so far with the player's ship next to them. */
  shipsSaved: number;
  /** The respawns beside a squadmate the player has left, whether a squadmate is online, and the ones used so far. */
  respawnCharges: number;
  /** The respawn charges earned so far, by saving a ship. */
  chargesEarned: number;
  squadmateOnline: boolean;
  respawnsBeside: number;
  /** Whether the red force field zaps the ship, and whether the Dreadnought that opens it is awake. */
  zapping: boolean;
  dreadnoughtAwake: boolean;
  /** Whether the gold arrow shows. */
  missionArrow: boolean;
  /** Whether an attack runs that the player was told of, its arrow on screen or not. */
  attackShown: boolean;
  /** The sector the ship is in, and the squadron's mission. */
  here: string | undefined;
  mission: string | undefined;
  cleared: ReadonlySet<string>;
  /** The enemies the player destroyed so far. */
  enemiesDestroyed: number;
  /** Whether the player owns two parts of one kind. */
  choosesParts: boolean;
}

/** What the moments remember from one frame to the next. */
export interface HintMemo {
  collected: number;
  hullHits: number;
  /** The friends seen down on screen, until they are back, and the ships seen there that need help, until they are gone. */
  downed: readonly string[];
  ships: readonly number[];
  saved: number;
  earned: number;
  /** The mission's sector, once the player destroyed enemies in it, until they leave. */
  shotIn: string | undefined;
  /** The sector the come-back hint is about, until it is cleared. */
  restIn: string | undefined;
  kills: number;
}

/** The hints whose moment came or lasts this frame, the ones the player did, and the memo for the next frame. */
export interface HintMoments {
  due: HintId[];
  done: HintId[];
  /** The hints with nothing left to say, though the player did nothing. */
  over: HintId[];
  /** The hints whose first step is done, which then have other words (#606, decision 34). */
  secondStep: HintId[];
  /** The hints due that skip the pause and the queue now (#606, decision 35). */
  atOnce: HintId[];
  memo: HintMemo;
}

/** A memo for a page that has not played yet. */
export const NO_HINT_MEMO: HintMemo = { collected: 0, hullHits: 0, downed: [], ships: [], saved: 0, earned: 0, shotIn: undefined, restIn: undefined, kills: 0 };

/** The moments of a frame of online play (#606, decision 12). */
export function hintMoments(frame: HintFrame, memo: HintMemo): HintMoments {
  const due: HintId[] = [];
  const done: HintId[] = [];
  const over: HintId[] = [];
  const secondStep: HintId[] = [];
  const atOnce: HintId[] = [];
  const mission = missionMoments(frame, memo, due, done, over);
  if (frame.playMs >= MAP_HINT_AFTER_MS) {
    due.push('map');
  }
  if (frame.mapOpen) {
    done.push('map');
  }
  if (frame.pickupOnScreen) {
    due.push('pickup');
  }
  if (frame.partsCollected !== memo.collected) {
    done.push('pickup');
  }
  if (!frame.frontShield) {
    over.push('frontShield');
  } else if (frame.hullHitsPastShield !== memo.hullHits) {
    due.push('frontShield');
  }
  const downed = reviveMoments(frame, memo, due, done, over);
  const ships = rescueMoments(frame, memo, due, done, over, secondStep);
  if (frame.respawnCharges > 0 && frame.squadmateOnline) {
    due.push('respawn');
    if (frame.chargesEarned !== memo.earned) {
      atOnce.push('respawn');
    }
  } else {
    over.push('respawn');
  }
  if (frame.respawnsBeside > 0) {
    done.push('respawn');
  }
  if (frame.zapping) {
    due.push('forceField');
  }
  if (frame.choosesParts) {
    due.push('parts');
  }
  if (frame.dreadnoughtAwake) {
    secondStep.push('forceField');
  }

  return {
    due,
    done,
    over,
    secondStep,
    atOnce,
    memo: { ...mission, collected: frame.partsCollected, hullHits: frame.hullHitsPastShield, downed, ships, saved: frame.shipsSaved, earned: frame.chargesEarned },
  };
}

/**
 * The hint about a downed friend (#606, decision 34): due while one is on
 * screen, next to them too, and done as they come back next to the player.
 * A respawn gives a whole hull, so it is not the player's doing; then, or if
 * they came back elsewhere or left, the hint is over. Gives the friends down
 * that were on screen.
 */
function reviveMoments(frame: HintFrame, memo: HintMemo, due: HintId[], done: HintId[], over: HintId[]): string[] {
  const down = frame.friends.filter((f) => f.damage >= MAX_DAMAGE);
  const onScreen = down.some((f) => f.onScreen);
  if (onScreen) {
    due.push('revive');
  }
  const back = memo.downed.filter((id) => !down.some((f) => f.id === id));
  if (back.some((id) => frame.friends.some((f) => f.id === id && f.near && f.damage > 0))) {
    done.push('revive');
  } else if (back.length > 0 && !onScreen) {
    over.push('revive');
  }

  return down.filter((f) => f.onScreen || memo.downed.includes(f.id)).map((f) => f.id);
}

/**
 * The hint about a ship that needs help (#606, decision 34): due while one is
 * on screen, guarded or not, done as one is saved next to the player, and
 * over as it is gone otherwise. Its second step is the nearest one's on
 * screen, once no guards hold it. Gives the ships that were on screen.
 */
function rescueMoments(frame: HintFrame, memo: HintMemo, due: HintId[], done: HintId[], over: HintId[], secondStep: HintId[]): number[] {
  const { ships } = frame;
  const onScreen = ships.filter((s) => s.onScreen);
  if (onScreen.length > 0) {
    due.push('rescue');
  }
  if (frame.shipsSaved !== memo.saved) {
    done.push('rescue');
  } else if (onScreen.length === 0 && memo.ships.some((id) => !ships.some((s) => s.id === id))) {
    over.push('rescue');
  }
  const nearest = (onScreen.length > 0 ? onScreen : ships).reduce<LostShip | undefined>((best, s) => (best === undefined || s.distance < best.distance ? s : best), undefined);
  if (nearest?.held === false) {
    secondStep.push('rescue');
  }

  return ships.filter((s) => s.onScreen || memo.ships.includes(s.id)).map((s) => s.id);
}

/**
 * The hints about the mission (#606): the gold arrow while it shows, which
 * the news of the mission comes before, but not during an attack the player
 * knows of, since a sector can be lost then (decision 32); clearing the
 * sector, once in it; and coming back for the rest, on leaving it after
 * destroying enemies there, until it is cleared. Enemies destroyed while it
 * is cleared are an attack's, and a sector an attack takes gets all new
 * ones, so those don't count (decision 34).
 */
function missionMoments(frame: HintFrame, memo: HintMemo, due: HintId[], done: HintId[], over: HintId[]): Pick<HintMemo, 'shotIn' | 'restIn' | 'kills'> {
  const { here, mission } = frame;
  let { restIn } = memo;
  if (restIn !== undefined && frame.cleared.has(restIn)) {
    over.push('comeBack');
    restIn = undefined;
  }
  if (frame.missionArrow && !frame.attackShown) {
    due.push('arrow');
  }
  if (mission === undefined || here !== mission) {
    const left = memo.shotIn;
    if (left !== undefined && here !== left && !frame.cleared.has(left)) {
      due.push('comeBack');
      restIn = left;
    }

    return { shotIn: undefined, restIn, kills: frame.enemiesDestroyed };
  }
  done.push('arrow');
  if (frame.cleared.has(mission)) {
    return { shotIn: undefined, restIn, kills: frame.enemiesDestroyed };
  }
  due.push('clear');

  return { shotIn: frame.enemiesDestroyed > memo.kills ? mission : memo.shotIn, restIn, kills: memo.kills };
}

/** What the Big Space Gun's hint needs to know of a frame: the fire button, the ship, the weapon fitted and the shots fired so far. */
export interface GunFrame {
  fireHeld: boolean;
  downed: boolean;
  weapon: string;
  shots: number;
}

/**
 * The Big Space Gun's hint: its moment is the fire button held with it
 * fitted, the ship up, alone too (#606, decision 20), and its first shot
 * does what it says (after the test of #611). shotsBefore is the shots of
 * the frame before.
 */
export function gunMoment(frame: GunFrame, shotsBefore: number): { due: boolean; done: boolean } {
  const fitted = frame.weapon === 'bigSpaceGun';

  return { due: frame.fireHeld && !frame.downed && fitted, done: fitted && frame.shots > shotsBefore };
}
