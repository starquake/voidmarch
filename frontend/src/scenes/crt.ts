import Phaser from 'phaser';

import type { Glass } from '../sim/crt.ts';
import {
  CRT_BEZEL_LIP_RGB,
  CRT_BEZEL_RGB,
  CRT_CORNER,
  CRT_EDGE_DARK,
  CRT_GLOW_AMOUNT,
  CRT_GLOW_BLUR,
  CRT_GLOW_HALVINGS,
  CRT_GLOW_STEPS,
  CRT_GLOW_THRESHOLD,
  CRT_LINE_DEPTH,
  CRT_MASK_DEPTH,
  CRT_SHADOW,
  CRT_SHADOW_DARK,
} from '../sim/tuning.ts';
import { Resample, registerResample } from './resample.ts';

/** The render node's name, as Phaser looks filters up. */
const CRT_NODE = 'FilterCrt';
const CRT_GLOW_NODE = 'FilterCrtGlow';

/**
 * The retro screen in one pass (#600). The picture is read where drawnAt
 * (sim/crt.ts) says the seen point is drawn, from the same numbers, with
 * bilinear lookups made by hand because framebuffers in pixel-art mode
 * filter to the nearest pixel. Scanlines and the mask follow the screen's
 * own pixels, in whole pixels, so they don't shimmer as the picture bends
 * or the camera moves. They move light, in linear light, from a line's gap
 * to its middle by shownLight's sums (sim/crt.ts), so the picture keeps its
 * brightness. Outside the glass it draws the bezel.
 */
const FRAGMENT_LINES = [
  '#pragma phaserTemplate(shaderName)',
  // mediump can be 16 bits on a phone, too coarse for pixel positions past 2048 (#180).
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform sampler2D uMainSampler;',
  'uniform vec2 inputSize;',
  'uniform float unit;',
  'uniform vec2 half_;',
  'uniform vec2 zone;',
  'uniform vec2 grow;',
  'uniform float bow;',
  'uniform float corner;',
  'uniform float shadow;',
  'uniform float shadowDark;',
  'uniform float edgeDark;',
  'uniform vec2 period;',
  'uniform vec2 depth;',
  'varying vec2 outTexCoord;',
  '#pragma phaserTemplate(fragmentHeader)',
  'void main ()',
  '{',
  '    vec2 px = outTexCoord * inputSize;',
  '    vec2 q = (px / unit - half_) * grow;',
  '    vec2 t = sign(q) * max((abs(q) - (half_ - zone)) / zone, 0.0);',
  '    vec2 s = q + bow * t * t.yx * t.yx;',
  '    vec2 p = clamp((s + half_) * unit, vec2(0.5), inputSize - 0.5) - 0.5;',
  '    vec2 f = fract(p);',
  '    vec2 i = floor(p);',
  '    vec3 a = texture2D(uMainSampler, (i + vec2(0.5, 0.5)) / inputSize).rgb;',
  '    vec3 b = texture2D(uMainSampler, (i + vec2(1.5, 0.5)) / inputSize).rgb;',
  '    vec3 c = texture2D(uMainSampler, (i + vec2(0.5, 1.5)) / inputSize).rgb;',
  '    vec3 d = texture2D(uMainSampler, (i + vec2(1.5, 1.5)) / inputSize).rgb;',
  // In linear light, where a square and a root are close enough to the real curve: a small bright thing between pixels keeps its light.
  '    vec3 plain = mix(mix(a * a, b * b, f.x), mix(c * c, d * d, f.x), f.y);',
  '    vec2 cell = floor(px);',
  '    vec3 light = max(plain, 0.001);',
  '    vec3 maskSwing = min(vec3(depth.y), 1.0 / light - 1.0);',
  '    vec3 lineSwing = clamp(1.0 / (light * (1.0 + maskSwing)) - 1.0, 0.0, depth.x);',
  '    float line = cos(6.2831853 * fract(cell.y / period.y));',
  '    vec3 stripe = cos(6.2831853 * (fract(cell.x / period.x) + vec3(0.0, 0.3333333, 0.6666667)));',
  '    vec3 color = sqrt(plain * (1.0 + lineSwing * line) * (1.0 + maskSwing * stripe));',
  '    vec2 e = abs(s) * unit - (half_ * unit - corner);',
  '    float dist = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - corner;',
  '    vec2 t2 = t * t;',
  '    color *= 1.0 - edgeDark * dot(t2, t2);',
  '    if (shadow > 0.0) {',
  '        color *= mix(1.0 - shadowDark, 1.0, smoothstep(0.0, shadow, -dist));',
  `        vec3 bezel = mix(vec3(${CRT_BEZEL_LIP_RGB.join(', ')}), vec3(${CRT_BEZEL_RGB.join(', ')}), smoothstep(0.0, shadow * 0.5, dist));`,
  '        color = mix(bezel, color, clamp(0.5 - dist, 0.0, 1.0));',
  '    }',
  '    gl_FragColor = vec4(color, 1.0);',
  '}',
];

const FRAGMENT = FRAGMENT_LINES.join('\n');

/** The lines of the shader that the strong look changes, and what it puts in their place. */
const SWING_LINE = '    vec3 lineSwing = clamp(1.0 / (light * (1.0 + maskSwing)) - 1.0, 0.0, depth.x);';
const COLOR_LINE = '    vec3 color = sqrt(plain * (1.0 + lineSwing * line) * (1.0 + maskSwing * stripe));';
const HEADER_LINE = 'varying vec2 outTexCoord;';

/**
 * The strong look's shader (#600, decision 12): the same picture with
 * lines that keep a least swing on bright things (lineSwing's floor in
 * sim/crt.ts), and the glow laid over the lines as withGlow does it. The
 * glow is the small blurred image of the picture's bright parts, read where
 * the picture is, with bilinear lookups made by hand.
 */
const GLOW_FRAGMENT = FRAGMENT_LINES.flatMap((line) => {
  switch (line) {
    case HEADER_LINE:
      return ['uniform sampler2D uMainSampler2;', 'uniform vec2 glowSize;', 'uniform float lineFloor;', 'uniform float glowAmount;', line];
    case SWING_LINE:
      return ['    vec3 lineSwing = clamp(1.0 / (light * (1.0 + maskSwing)) - 1.0, lineFloor, depth.x);'];
    case COLOR_LINE:
      return [
        '    vec3 lit = min(plain * (1.0 + lineSwing * line) * (1.0 + maskSwing * stripe), 1.0);',
        '    vec2 gp = clamp((s + half_) * unit / inputSize, 0.0, 1.0) * glowSize - 0.5;',
        '    vec2 gf = fract(gp);',
        '    vec2 gi = floor(gp);',
        '    vec3 ga = texture2D(uMainSampler2, (gi + vec2(0.5, 0.5)) / glowSize).rgb;',
        '    vec3 gb = texture2D(uMainSampler2, (gi + vec2(1.5, 0.5)) / glowSize).rgb;',
        '    vec3 gc = texture2D(uMainSampler2, (gi + vec2(0.5, 1.5)) / glowSize).rgb;',
        '    vec3 gd = texture2D(uMainSampler2, (gi + vec2(1.5, 1.5)) / glowSize).rgb;',
        '    vec3 glow = mix(mix(ga, gb, gf.x), mix(gc, gd, gf.x), gf.y);',
        '    vec3 color = sqrt(1.0 - (1.0 - lit) * (1.0 - min(glowAmount * glow, 1.0)));',
      ];
    default:
      return [line];
  }
}).join('\n');

// A changed line above would no longer be found, and the glow would go without a word.
if ([HEADER_LINE, SWING_LINE, COLOR_LINE].some((line) => !FRAGMENT_LINES.includes(line))) {
  throw new Error('the strong look\'s shader lines are not in the screen shader');
}

/** The screen filter's controller: it holds what the shader needs, set when the look or the screen's size changes. */
export class Crt extends Phaser.Filters.Controller {
  unit = 1;
  readonly half: [number, number] = [1, 1];
  readonly zone: [number, number] = [1, 1];
  readonly grow: [number, number] = [1, 1];
  bow = 0;
  corner = 0;
  shadow = 0;
  edgeDark = 0;
  /** The mask's and the scanlines' periods, in canvas pixels. */
  readonly period: [number, number] = [3, 2];
  /** How far the scanlines and the mask swing a dim pixel's light: lineSwing and maskSwing in sim/crt.ts. */
  readonly depth: [number, number] = [CRT_LINE_DEPTH, CRT_MASK_DEPTH];
  /** The least a line swings however bright the pixel; only the strong look's shader reads it. */
  lineFloor = 0;

  constructor(camera: Phaser.Cameras.Scene2D.Camera, node = CRT_NODE) {
    super(camera, node);
  }

  /** Takes glass's shape, the scanlines' period in canvas pixels and their depth, the mask's period, and the least a line swings, which only the strong look has. */
  shape(glass: Glass, linePx: number, lineDepth: number, maskPx: number, lineFloor = 0): void {
    this.depth[0] = lineDepth;
    this.lineFloor = Math.min(lineFloor, lineDepth);
    this.unit = glass.unit;
    this.half[0] = glass.halfX;
    this.half[1] = glass.halfY;
    this.zone[0] = glass.zoneX;
    this.zone[1] = glass.zoneY;
    this.grow[0] = glass.growX;
    this.grow[1] = glass.growY;
    this.bow = glass.bow;
    this.corner = glass.curved ? CRT_CORNER * glass.unit : 0;
    this.shadow = glass.curved ? CRT_SHADOW * glass.unit : 0;
    this.edgeDark = glass.curved ? CRT_EDGE_DARK : 0;
    this.period[0] = maskPx;
    this.period[1] = linePx;
  }
}

/**
 * The strong look's controller (#600, decision 12), for play without touch
 * controls: the same glass with deeper lines, and the two filters that make
 * its glow, which its node runs itself.
 */
export class GlowCrt extends Crt {
  /** The halvings that shrink the picture: each averages 2x2 pixels, so nothing small is skipped and the glow doesn't flicker as things move. */
  readonly halvings: readonly Resample[];
  readonly blur: Phaser.Filters.Blur;
  /** How strongly the glow is laid over the lines. */
  readonly glowAmount = CRT_GLOW_AMOUNT;

  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    super(camera, CRT_GLOW_NODE);
    this.halvings = Array.from({ length: CRT_GLOW_HALVINGS }, (_, i) => (i === 0 ? new Resample(camera, 0.5, CRT_GLOW_THRESHOLD, true) : new Resample(camera, 0.5)));
    this.blur = new Phaser.Filters.Blur(camera, 0, CRT_GLOW_BLUR, CRT_GLOW_BLUR, 1, 0xffffff, CRT_GLOW_STEPS);
  }

}

/** Draws the screen filter. */
class CrtNode extends Phaser.Renderer.WebGL.RenderNodes.BaseFilterShader {
  private readonly inputSize: [number, number] = [1, 1];

  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager, name = CRT_NODE, fragment = FRAGMENT) {
    super(name, manager, undefined, fragment);
  }

  override run(
    controller: Phaser.Filters.Controller,
    inputDrawingContext: Phaser.Renderer.WebGL.DrawingContext,
    outputDrawingContext?: Phaser.Renderer.WebGL.DrawingContext,
    padding?: Phaser.Geom.Rectangle,
  ): Phaser.Renderer.WebGL.DrawingContext {
    this.inputSize[0] = inputDrawingContext.width;
    this.inputSize[1] = inputDrawingContext.height;

    return super.run(controller, inputDrawingContext, outputDrawingContext, padding);
  }

  override setupUniforms(controller: Phaser.Filters.Controller): void {
    if (!(controller instanceof Crt)) {
      return;
    }
    const set = this.programManager;
    set.setUniform('inputSize', this.inputSize);
    set.setUniform('unit', controller.unit);
    set.setUniform('half_', controller.half);
    set.setUniform('zone', controller.zone);
    set.setUniform('grow', controller.grow);
    set.setUniform('bow', controller.bow);
    set.setUniform('corner', controller.corner);
    set.setUniform('shadow', controller.shadow);
    set.setUniform('shadowDark', CRT_SHADOW_DARK);
    set.setUniform('edgeDark', controller.edgeDark);
    set.setUniform('period', controller.period);
    set.setUniform('depth', controller.depth);
  }
}

/** A filter's node: Phaser types getNode as a plain render node, whose run returns nothing. */
interface FilterNode {
  run(
    controller: Phaser.Filters.Controller,
    inputDrawingContext: Phaser.Renderer.WebGL.DrawingContext,
    outputDrawingContext?: Phaser.Renderer.WebGL.DrawingContext,
    padding?: Phaser.Geom.Rectangle,
  ): Phaser.Renderer.WebGL.DrawingContext;
}

/** No padding: the glow's small image must lie exactly over the picture. */
const NO_PADDING = new Phaser.Geom.Rectangle();

/** Draws the strong look: first the glow's small image from the picture, then the screen with it. */
class GlowCrtNode extends CrtNode {
  private glow: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper | undefined;
  private readonly glowSize: [number, number] = [1, 1];

  constructor(manager: Phaser.Renderer.WebGL.RenderNodes.RenderNodeManager) {
    super(manager, CRT_GLOW_NODE, GLOW_FRAGMENT);
  }

  override run(
    controller: Phaser.Filters.Controller,
    inputDrawingContext: Phaser.Renderer.WebGL.DrawingContext,
    outputDrawingContext?: Phaser.Renderer.WebGL.DrawingContext,
    padding?: Phaser.Geom.Rectangle,
  ): Phaser.Renderer.WebGL.DrawingContext {
    if (!(controller instanceof GlowCrt)) {
      return super.run(controller, inputDrawingContext, outputDrawingContext, padding);
    }
    // The picture is read twice, so it stays out of its pool until the screen is drawn.
    inputDrawingContext.lock(this);
    let small = inputDrawingContext;
    for (const halving of controller.halvings) {
      small = this.filterNode(halving).run(halving, small, undefined, NO_PADDING);
    }
    const glow = this.filterNode(controller.blur).run(controller.blur, small, undefined, NO_PADDING);
    inputDrawingContext.unlock(this);
    this.glow = glow.texture ?? undefined;
    this.glowSize[0] = glow.width;
    this.glowSize[1] = glow.height;
    const output = super.run(controller, inputDrawingContext, outputDrawingContext, padding);
    glow.release();

    return output;
  }

  /** The node that draws filter, as Phaser's own filter lists look it up. */
  private filterNode(filter: Phaser.Filters.Controller): FilterNode {
    return this.manager.getNode(filter.renderNode) as unknown as FilterNode;
  }

  override setupTextures(_controller: Phaser.Filters.Controller, textures: Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper[]): void {
    if (this.glow !== undefined) {
      textures[1] = this.glow;
    }
  }

  override setupUniforms(controller: Phaser.Filters.Controller): void {
    super.setupUniforms(controller);
    if (!(controller instanceof GlowCrt)) {
      return;
    }
    const set = this.programManager;
    set.setUniform('uMainSampler2', 1);
    set.setUniform('glowSize', this.glowSize);
    set.setUniform('lineFloor', controller.lineFloor);
    set.setUniform('glowAmount', controller.glowAmount);
  }
}

/** Makes the screen filters known to the renderer, once. */
export function registerCrt(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
  registerResample(renderer);
  if (renderer.renderNodes.getNode(CRT_NODE) === null) {
    renderer.renderNodes.addNodeConstructor(CRT_NODE, CrtNode);
  }
  if (renderer.renderNodes.getNode(CRT_GLOW_NODE) === null) {
    renderer.renderNodes.addNodeConstructor(CRT_GLOW_NODE, GlowCrtNode);
  }
}
