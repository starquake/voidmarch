/** The player cards (#526): a card per squadmate under the HUD's panel, with their hull and shield. */
import { hullPips, shieldPips, type Pips } from './hud.ts';
import { damageState, type DamageState } from './loadout.ts';
import { MAX_DAMAGE } from './rules.gen.ts';
import { MAX_CARDS } from './tuning.ts';

/** Another player as the cards know them, as their ship was last drawn. */
export interface PlayerVitals {
  id: string;
  name: string;
  /** Their color as 0xRRGGBB. */
  color: number;
  squadron: string;
  /** Hits taken; MAX_DAMAGE is down. */
  damage: number;
  /** Shield charges left, fractional while recharging. */
  shield: number;
  /** How many charges their fitted shield holds. */
  strength: number;
  /** A downed ship's revive progress, from 0 to 1. */
  revive: number;
}

/** One card as drawn: only what it shows, so an unchanged card compares equal. */
export interface PlayerCard {
  id: string;
  name: string;
  /** Their color as CSS. */
  color: string;
  /** Which hull picture the portrait shows. */
  portrait: DamageState;
  hull: Pips;
  /** One block per charge, each under the hull block in its column (decision 2). */
  shield: Pips;
  down: boolean;
  /** A downed ship's revive progress in whole percent; 0 while up. */
  revive: number;
}

const cssColor = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** A player's card. */
export function playerCard(p: PlayerVitals): PlayerCard {
  const down = p.damage >= MAX_DAMAGE;

  return {
    id: p.id,
    name: p.name,
    color: cssColor(p.color),
    portrait: damageState(p.damage),
    hull: hullPips(p.damage),
    shield: shieldPips(p.shield, Math.min(p.strength, MAX_DAMAGE)),
    down,
    revive: down ? Math.round(Math.min(1, Math.max(0, p.revive)) * 100) : 0,
  };
}

/**
 * The cards for your squadmates, at most MAX_CARDS, in the order they joined
 * the squadron (joined, by id), so a card never jumps when someone is hurt.
 * One not in joined yet comes after, in the order it came in. Players in
 * other squadrons get none (decision 1).
 */
export function playerCards(players: readonly PlayerVitals[], squadron: string, joined: readonly string[] = []): PlayerCard[] {
  const place = (p: PlayerVitals): number => {
    const i = joined.indexOf(p.id);

    return i < 0 ? joined.length : i;
  };

  return squadron === ''
    ? []
    : players
        .filter((p) => p.squadron === squadron)
        .sort((a, b) => place(a) - place(b))
        .slice(0, MAX_CARDS)
        .map(playerCard);
}
