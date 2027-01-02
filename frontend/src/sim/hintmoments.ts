import type { HintId } from './hints.ts';
import { MAP_HINT_AFTER_MS } from './tuning.ts';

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
  downedOnScreen: boolean;
  /** Whether the ship, up, is near enough a downed one to bring it back. */
  nearDowned: boolean;
  /** Whether a ship that needs help is on screen, guarded or not. */
  helpOnScreen: boolean;
  /** Whether the ship, up, is near enough a ship whose guards are gone to save it. */
  nearFreeShip: boolean;
  /** The respawn charges earned so far, and the respawns beside a friend. */
  chargesEarned: number;
  respawnsBeside: number;
  /** Whether the red force field zaps the ship. */
  zapping: boolean;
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
}

/** What the moments remember from one frame to the next. */
export interface HintMemo {
  collected: number;
  hullHits: number;
  charges: number;
  /** The mission's sector, once the player destroyed enemies in it, until they leave. */
  shotIn: string | undefined;
  kills: number;
}

/** The hints whose moment came or lasts this frame, the ones the player did, and the memo for the next frame. */
export interface HintMoments {
  due: HintId[];
  done: HintId[];
  memo: HintMemo;
}

/** A memo for a page that has not played yet. */
export const NO_HINT_MEMO: HintMemo = { collected: 0, hullHits: 0, charges: 0, shotIn: undefined, kills: 0 };

/** The moments of a frame of online play (#606, decision 12). */
export function hintMoments(frame: HintFrame, memo: HintMemo): HintMoments {
  const due: HintId[] = [];
  const done: HintId[] = [];
  const mission = missionMoments(frame, memo, due, done);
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
  if (frame.hullHitsPastShield !== memo.hullHits) {
    due.push('frontShield');
  }
  if (frame.downedOnScreen) {
    due.push('revive');
  }
  if (frame.nearDowned) {
    done.push('revive');
  }
  if (frame.helpOnScreen) {
    due.push('rescue');
  }
  if (frame.nearFreeShip) {
    done.push('rescue');
  }
  if (frame.chargesEarned !== memo.charges) {
    due.push('respawn');
  }
  if (frame.respawnsBeside > 0) {
    done.push('respawn');
  }
  if (frame.zapping) {
    due.push('forceField');
  }

  return {
    due,
    done,
    memo: { ...mission, collected: frame.partsCollected, hullHits: frame.hullHitsPastShield, charges: frame.chargesEarned },
  };
}

/**
 * The hints about the mission (#606): the gold arrow while it shows, which
 * the news of the mission comes before, but not during an attack the player
 * knows of, since a sector can be lost then (decision 32); clearing the sector, once in it;
 * and coming back for the rest, on leaving it after destroying enemies there.
 */
function missionMoments(frame: HintFrame, memo: HintMemo, due: HintId[], done: HintId[]): Pick<HintMemo, 'shotIn' | 'kills'> {
  const { here, mission } = frame;
  if (frame.missionArrow && !frame.attackShown) {
    due.push('arrow');
  }
  if (mission === undefined || here !== mission) {
    const left = memo.shotIn;
    if (left !== undefined && here !== left && !frame.cleared.has(left)) {
      due.push('comeBack');
    }

    return { shotIn: undefined, kills: frame.enemiesDestroyed };
  }
  done.push('arrow');
  if (!frame.cleared.has(mission)) {
    due.push('clear');
  }

  return { shotIn: frame.enemiesDestroyed > memo.kills ? mission : memo.shotIn, kills: memo.kills };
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
