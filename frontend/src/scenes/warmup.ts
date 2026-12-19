import Phaser from 'phaser';

import { warmUpDraws, type WarmUpDraw } from '../warmup.ts';
import { PICKUP_GLOW_STRENGTH } from '../sim/tuning.ts';

/** The off-screen texture the draws go into, and the prefix of the plain textures they draw. */
const TARGET_KEY = 'warm-up';
const TARGET_PX = 8;

/** The key of the warm-up's ith plain texture. */
const pixelKey = (i: number): string => `${TARGET_KEY}-${String(i)}`;

/** A plain white pixel as a texture of its own. */
function addPixel(textures: Phaser.Textures.TextureManager, key: string): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d');
  if (context !== null) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 1, 1);
  }
  textures.addCanvas(key, canvas);
}

/** The sprites for one draw, drawn by nothing but the off-screen texture. */
function spritesFor(scene: Phaser.Scene, draw: WarmUpDraw, pixels: readonly string[]): Phaser.GameObjects.Image[] {
  if (draw.kind === 'batch') {
    return pixels.slice(0, draw.textures).map((key, i) => scene.make.image({ x: i % TARGET_PX, y: Math.floor(i / TARGET_PX) % TARGET_PX, key }, false));
  }
  const glowing = scene.make.image({ x: TARGET_PX / 2, y: TARGET_PX / 2, key: pixelKey(0) }, false).enableFilters();
  glowing.filters?.internal.addGlow(0xffffff, PICKUP_GLOW_STRENGTH, 0, 1, false, draw.quality, draw.distance);

  return [glowing];
}

/**
 * Draws, once and off screen, what builds the shaders that play would
 * otherwise build the first time it needs them (#471): a batch of sprites
 * from each count of textures the GPU batches, and the pickups' glow.
 * Nothing on a canvas renderer, which has no shaders.
 */
export function warmUp(scene: Phaser.Scene): void {
  const renderer = scene.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
    return;
  }
  const draws = warmUpDraws(renderer.renderNodes.maxParallelTextureUnits);
  const most = Math.max(...draws.map((d) => (d.kind === 'batch' ? d.textures : 1)));
  const pixels = Array.from({ length: most }, (_, i) => pixelKey(i));
  for (const key of pixels) {
    addPixel(scene.textures, key);
  }
  const target = scene.textures.addDynamicTexture(TARGET_KEY, TARGET_PX, TARGET_PX);
  if (target !== null) {
    // One render per draw, so each batch holds exactly its count of textures.
    for (const draw of draws) {
      const sprites = spritesFor(scene, draw, pixels);
      target.clear().draw(sprites).render();
      for (const sprite of sprites) {
        sprite.destroy();
      }
    }
  }
  for (const key of [TARGET_KEY, ...pixels]) {
    scene.textures.remove(key);
  }
}

/**
 * Blocks until the GPU has done all it was sent: a WebGL call returns
 * before the GPU draws, and the shaders of a frame's first draws are built
 * then. Reading one pixel back waits for it.
 */
export function finishDrawing(renderer: Phaser.Renderer.Canvas.CanvasRenderer | Phaser.Renderer.WebGL.WebGLRenderer): void {
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
    return;
  }
  const gl = renderer.gl;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}
