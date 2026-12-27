import Phaser from 'phaser';

import { HEADING_FONT, UI_FONT } from '../sim/tuning.ts';
import { WARM_UP_GLYPHS, warmUpDraws, type WarmUpDraw } from '../warmup.ts';
import { measureLabelFont } from './labels.ts';
import { wearPickupGlow } from './pickups.ts';

/** The off-screen texture the draws go into, and the prefix of the plain textures they draw. */
const TARGET_KEY = 'warm-up';
const TARGET_PX = 8;
/** The size the glyphs are measured at: the search for a font that has them is the cost, whatever the size. */
const GLYPH_FONT_PX = 16;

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
  const glowing = scene.make.image({ x: TARGET_PX / 2, y: TARGET_PX / 2, key: pixelKey(0) }, false);
  wearPickupGlow(glowing, 0xffffff);

  return [glowing];
}

/** Measures the texts' characters beyond ASCII in each of the game's fonts, so the browser finds a font for those they lack now, not in play (#564). */
function warmUpGlyphs(): void {
  const context = document.createElement('canvas').getContext('2d');
  if (context === null) {
    return;
  }
  for (const font of [UI_FONT, HEADING_FONT]) {
    context.font = `${String(GLYPH_FONT_PX)}px ${font}`;
    context.measureText(WARM_UP_GLYPHS);
  }
}

/**
 * Does, once and off screen, what play would otherwise do the first time it
 * needs it. It measures the characters the fonts lack (#564) and the
 * labels' font (#575), and draws what builds the shaders (#471): a batch of
 * sprites from each count of textures the GPU batches, and the pickups'
 * glow. A canvas renderer has no shaders, so it only measures.
 */
export function warmUp(scene: Phaser.Scene): void {
  warmUpGlyphs();
  measureLabelFont(scene);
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
