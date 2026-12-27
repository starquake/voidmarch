import Phaser from 'phaser';

import { UI_FONT } from '../sim/tuning.ts';

/** The labels under ships and derelicts in the world: small, in the UI font, with a hard black shadow. */
const LABEL_FONT_SIZE = '8px';
const LABEL_SHADOW = { offsetX: 1, offsetY: 1, color: '#000000', blur: 0, fill: true };

/** The label font's height, measured at boot, so a label made in play skips Phaser's own measure of it (#575). */
let labelMetrics: Phaser.Types.GameObjects.Text.TextMetrics | undefined;

function labelStyle(color: string, resolution: number): Phaser.Types.GameObjects.Text.TextStyle {
  const style: Phaser.Types.GameObjects.Text.TextStyle = { fontFamily: UI_FONT, fontSize: LABEL_FONT_SIZE, color, resolution, shadow: LABEL_SHADOW };
  if (labelMetrics !== undefined) {
    style.metrics = labelMetrics;
  }

  return style;
}

/** Measures the label font once, at boot, after the fonts have loaded. */
export function measureLabelFont(scene: Phaser.Scene): void {
  const text = scene.make.text({ style: labelStyle('#ffffff', 1) }, false);
  labelMetrics = text.getTextMetrics();
  text.destroy();
}

/**
 * A label centered under (x, y), drawn once: its words, color and shadow
 * are all in the style it is made with, where setting them after would
 * draw it again and send it to the GPU each time.
 */
export function addLabel(scene: Phaser.Scene, x: number, y: number, words: string, color: string, resolution: number): Phaser.GameObjects.Text {
  return scene.add.text(x, y, words, labelStyle(color, resolution)).setOrigin(0.5, 0);
}
