import Phaser from 'phaser';

import { redEdge } from '../sim/smalleffects.ts';
import { RED_EDGE_COLOR, RED_EDGE_INNER } from '../sim/tuning.ts';
import { edgeImage } from '../vignette.ts';

const KEY = 'red-edge';
/** The image's size; stretched with smoothing over the screen, its gradient needs no more. */
const SIZE = 256;

/**
 * The red edge that pulses while one more hit takes the ship down (#605):
 * one stretched image for the HUD camera, made at boot like the vignette.
 * It is a warning, so it shows whatever the Effects setting.
 */
export class RedEdge {
  readonly image: Phaser.GameObjects.Image;
  /** When the hull got low, in seconds, or undefined while it isn't. */
  private since: number | undefined;

  constructor(scene: Phaser.Scene) {
    if (!scene.textures.exists(KEY)) {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE;
      canvas.height = SIZE;
      canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(edgeImage(SIZE, RED_EDGE_COLOR, RED_EDGE_INNER)), SIZE, SIZE), 0, 0);
      scene.textures.addCanvas(KEY, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    this.image = scene.add.image(0, 0, KEY).setOrigin(0, 0).setVisible(false);
  }

  /** Shows it for the ship's damage at now, in seconds. */
  update(damage: number, downed: boolean, now: number): void {
    const { alpha, since } = redEdge(damage, downed, now, this.since);
    this.since = since;
    this.image.setVisible(alpha > 0).setAlpha(alpha);
  }

  /** Its alpha while it shows, else 0, for the E2E tests. */
  get shown(): number {
    return this.image.visible ? this.image.alpha : 0;
  }
}
