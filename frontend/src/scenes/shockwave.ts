import Phaser from 'phaser';

import { shaderWave, type ScreenWave } from '../sim/explosions.ts';
import { SHOCKWAVE_BAND, SHOCKWAVES_AT_ONCE } from '../sim/tuning.ts';

/** The render node's name, as Phaser looks filters up. */
const SHOCKWAVE_NODE = 'FilterShockwave';

/**
 * Bends the picture round each wave's ring (#604): a pixel near the ring
 * reads from a little further out or in, most where the ring is. A wave is
 * its center and radius in the input's pixels, with y up as GL has it, and
 * how far it bends; a wave that bends 0 changes nothing.
 */
const FRAGMENT = [
  '#pragma phaserTemplate(shaderName)',
  // mediump can be 16 bits on a phone, too coarse for pixel positions past 2048 (#180).
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform sampler2D uMainSampler;',
  'uniform vec2 inputSize;',
  'uniform float band;',
  ...Array.from({ length: SHOCKWAVES_AT_ONCE }, (_, i) => `uniform vec4 wave${String(i)};`),
  'varying vec2 outTexCoord;',
  '#pragma phaserTemplate(fragmentHeader)',
  'vec2 bend (vec2 p, vec4 wave)',
  '{',
  '    vec2 d = p - wave.xy;',
  '    float dist = max(length(d), 0.001);',
  '    float k = (dist - wave.z) / band;',
  '    return d / dist * wave.w * k * exp(-k * k);',
  '}',
  'void main ()',
  '{',
  '    vec2 p = outTexCoord * inputSize;',
  '    vec2 offset = vec2(0.0);',
  ...Array.from({ length: SHOCKWAVES_AT_ONCE }, (_, i) => `    offset += bend(p, wave${String(i)});`),
  '    gl_FragColor = texture2D(uMainSampler, (p - offset) / inputSize);',
  '}',
].join('\n');

/** The shockwaves' bend, a filter on the world's camera; it is off while no wave runs. */
export class Shockwave extends Phaser.Filters.Controller {
  /** The waves running, at most SHOCKWAVES_AT_ONCE of them. */
  waves: ScreenWave[] = [];
  /** How wide a wave's band is, in the camera's pixels. */
  band = SHOCKWAVE_BAND;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, SHOCKWAVE_NODE);
  }
}

/** Draws its input bent round each of the controller's waves. */
class ShockwaveNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  private inputSize: [number, number] = [1, 1];
  private waves: ScreenWave[] = [];
  private band = SHOCKWAVE_BAND;
  private scale = 1;

  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super(SHOCKWAVE_NODE, manager, undefined, FRAGMENT);
  }

  override run(
    controller: Phaser.Filters.Controller,
    inputDrawingContext: Phaser.Renderer.WebGL.DrawingContext,
    outputDrawingContext?: Phaser.Renderer.WebGL.DrawingContext,
  ): Phaser.Renderer.WebGL.DrawingContext {
    this.waves = controller instanceof Shockwave ? controller.waves : [];
    this.band = controller instanceof Shockwave ? controller.band : SHOCKWAVE_BAND;
    this.inputSize = [inputDrawingContext.width, inputDrawingContext.height];
    this.scale = inputDrawingContext.width / Math.max(1, controller.camera.width);

    return super.run(controller, inputDrawingContext, outputDrawingContext, new Phaser.Geom.Rectangle());
  }

  override setupUniforms(): void {
    const [, height] = this.inputSize;
    this.programManager.setUniform('inputSize', this.inputSize);
    this.programManager.setUniform('band', this.band * this.scale);
    for (let i = 0; i < SHOCKWAVES_AT_ONCE; i++) {
      const w = this.waves[i];
      this.programManager.setUniform(`wave${String(i)}`, w === undefined ? [0, 0, 0, 0] : shaderWave(w, height, this.scale));
    }
  }
}

/** Makes the Shockwave filter known to the renderer, once. */
export function registerShockwave(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
  if (renderer.renderNodes.getNode(SHOCKWAVE_NODE) === null) {
    renderer.renderNodes.addNodeConstructor(SHOCKWAVE_NODE, ShockwaveNode);
  }
}
