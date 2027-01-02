/**
 * A draw the boot makes off screen, so the shader it needs is built before
 * play (#471): sprites from this many textures in one batch, or a sprite
 * wearing the pickups' glow.
 */
export type WarmUpDraw = { kind: 'batch'; textures: number } | { kind: 'glow' };

/**
 * The draws that build every shader play can need beyond those of its first
 * frame. Phaser builds its sprite shader again for each count of textures in
 * a batch, the first time a batch holds that many, up to texturesPerBatch;
 * and its Glow filter's for each quality and distance, which the pickups'
 * glow sets.
 */
export function warmUpDraws(texturesPerBatch: number): WarmUpDraw[] {
  const most = Math.max(1, Math.floor(texturesPerBatch));
  const batches = Array.from({ length: most }, (_, i): WarmUpDraw => ({ kind: 'batch', textures: i + 1 }));

  return [...batches, { kind: 'glow' }];
}

/**
 * Every character beyond ASCII that the game's texts can draw (a unit test
 * reads them from the sources). The game's fonts lack some of them, and the
 * first text that draws one makes the browser search for a font that has
 * it, which can halt a frame (#564), so the boot measures them all in each
 * font.
 */
export const WARM_UP_GLYPHS = '\u00a0·–…→■□●▲◆';
