import { PICKUP_GLOW_DISTANCE, PICKUP_GLOW_QUALITY } from './sim/tuning.ts';

/**
 * A draw the boot makes off screen, so the shader it needs is built before
 * play (#471): sprites from this many textures in one batch, or a sprite
 * wearing the pickups' glow.
 */
export type WarmUpDraw = { kind: 'batch'; textures: number } | { kind: 'glow'; quality: number; distance: number };

/**
 * The draws that build every shader play can need beyond those of its first
 * frame. Phaser builds its sprite shader again for each count of textures in
 * a batch, the first time a batch holds that many, up to texturesPerBatch;
 * and its Glow filter's for each quality and distance.
 */
export function warmUpDraws(texturesPerBatch: number): WarmUpDraw[] {
  const most = Math.max(1, Math.floor(texturesPerBatch));
  const batches = Array.from({ length: most }, (_, i): WarmUpDraw => ({ kind: 'batch', textures: i + 1 }));

  return [...batches, { kind: 'glow', quality: PICKUP_GLOW_QUALITY, distance: PICKUP_GLOW_DISTANCE }];
}
