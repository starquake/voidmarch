import { versioned } from './net/static.ts';
import { DAMAGE_STATES, type DamageState } from './sim/loadout.ts';
import { hullUrl } from './sprites.ts';

/** The hull pictures decoded at boot, held so the browser keeps them ready for the player cards (#465). */
const held: HTMLImageElement[] = [];

/** The URL of a player card's portrait (#526): the hull picture for the ship's damage. */
export const portraitUrl = (state: DamageState): string => versioned(hullUrl(state));

/**
 * Loads and decodes the four hull pictures as page images, so a card that
 * shows one later loads and decodes nothing during play (#465). Resolves
 * once each is decoded or has failed: a missing portrait never holds the game.
 */
export async function decodePortraits(doc: Document = document): Promise<void> {
  await Promise.all(
    DAMAGE_STATES.map(async (state) => {
      const image = doc.createElement('img');
      image.src = portraitUrl(state);
      try {
        await image.decode();
        held.push(image);
      } catch {
        // The card shows its frame without the ship.
      }
    }),
  );
}
