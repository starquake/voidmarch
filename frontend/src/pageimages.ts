import { STATIC, versioned } from './net/static.ts';
import { DAMAGE_STATES, type DamageState } from './sim/loadout.ts';
import { PARTS } from './sim/parts.ts';
import { CAPTAIN_FACES_URL, hullUrl, pickupFile } from './sprites.ts';

/** The page images decoded at boot, held so the browser keeps them ready for the HUD (#465). */
const held: HTMLImageElement[] = [];

/** The URL of a player card's portrait (#526): the hull picture for the ship's damage. */
export const portraitUrl = (state: DamageState): string => versioned(hullUrl(state));

/** The URL of a part's icon in the HUD's gauge and part lists (#191): its pickup's strip, by its file name. */
export const partIconUrl = (file: string): string => versioned(`${STATIC}assets/pickups/${file}.png`);

/** The URL of the sheet with the boss captains' faces (#417). */
export const captainFacesUrl = (): string => versioned(CAPTAIN_FACES_URL);

/** Every picture the page can show during play: each hull portrait, each part's icon and the captains' faces. */
export const pageImageUrls = (): string[] => [...DAMAGE_STATES.map(portraitUrl), ...PARTS.map((part) => partIconUrl(pickupFile(part))), captainFacesUrl()];

/**
 * Loads and decodes the HUD's pictures as page images, so a card or a part
 * list that shows one later loads and decodes nothing during play (#465,
 * #555). Resolves once each is decoded or has failed: a missing picture never
 * holds the game.
 */
export async function decodePageImages(urls: readonly string[] = pageImageUrls(), doc: Document = document): Promise<void> {
  await Promise.all(
    urls.map(async (url) => {
      const image = doc.createElement('img');
      image.src = url;
      try {
        await image.decode();
        held.push(image);
      } catch {
        // The HUD shows the picture's frame without it.
      }
    }),
  );
}
