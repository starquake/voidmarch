import { CRT_BEND_ZONE, CRT_BEZEL, CRT_BOW, CRT_CORNER, CRT_LINE_DEPTH, CRT_LINE_DEPTH_OFF_GRID, CRT_MASK_DEPTH, CRT_STRONG_FLOOR, CRT_STRONG_GAP } from './tuning.ts';

/**
 * The retro looks the settings offer (#600): a curved glass tube with a
 * bezel, scanlines on a flat screen, or the plain picture.
 */
export const SCREEN_LOOKS = ['crt', 'scanlines', 'off'] as const;
export type ScreenLook = (typeof SCREEN_LOOKS)[number];

/** Whether value is one of the looks, for reading a saved one. */
export function isScreenLook(value: unknown): value is ScreenLook {
  return SCREEN_LOOKS.some((look) => look === value);
}

/** The look a browser starts with: the tube, or the plain picture where WebGL draws in software, as the effects do (#234). */
export function defaultLook(softwareRenderer: boolean): ScreenLook {
  return softwareRenderer ? 'off' : 'crt';
}

/**
 * The look a change of the settings row turns on after the filter was found
 * to draw black, to try it again: the look from before, or the row's next
 * one when that was off.
 */
export function lookToRetry(picked: ScreenLook | undefined, softwareRenderer: boolean, next: ScreenLook): ScreenLook {
  const before = picked ?? defaultLook(softwareRenderer);

  return before === 'off' ? next : before;
}

/** The numbers the shader and the aim share: one glass for one screen size. */
export interface Glass {
  /** False for a flat screen: the picture is drawn where it is seen. */
  curved: boolean;
  /** Half the screen's short side, in canvas pixels. */
  unit: number;
  /** Half the screen's width and height, in units. */
  halfX: number;
  halfY: number;
  /** How far from the left and right, and from the top and bottom, the bend reaches, in units. */
  zoneX: number;
  zoneY: number;
  /** The bow, in units; 0 on a flat screen. */
  bow: number;
  /** How much smaller the picture is drawn to leave room for the bezel, per axis: the seen place times this is the drawn one, before the bow. */
  growX: number;
  growY: number;
}

/** The glass for a canvas of width by height pixels with look. */
export function glassFor(look: ScreenLook, width: number, height: number): Glass {
  const unit = Math.max(1, Math.min(width, height)) / 2;
  const halfX = Math.max(1, width) / 2 / unit;
  const halfY = Math.max(1, height) / 2 / unit;
  const curved = look === 'crt';

  return {
    curved,
    unit,
    halfX,
    halfY,
    zoneX: Math.min(halfX, CRT_BEND_ZONE),
    zoneY: Math.min(halfY, CRT_BEND_ZONE),
    bow: curved ? CRT_BOW : 0,
    growX: curved ? halfX / (halfX - CRT_BEZEL) : 1,
    growY: curved ? halfY / (halfY - CRT_BEZEL) : 1,
  };
}

/** How far the HUD's corners move in to stay on the glass, in canvas pixels: the bezel and the bow. */
export function glassInset(glass: Glass): number {
  return glass.curved ? Math.ceil((CRT_BEZEL + glass.bow) * glass.unit) : 0;
}

/**
 * How far from the screen's two edges an item in a corner sits, in canvas
 * pixels, for an item that sits margin in on a flat screen: past the bezel
 * and the bow, and further only where the glass's round corner would cut it.
 * The round corner grows with the screen and a margin doesn't.
 */
export function cornerOffset(glass: Glass, margin: number): number {
  if (!glass.curved) {
    return margin;
  }
  const round = Math.ceil((CRT_BEZEL + glass.bow + CRT_CORNER * (1 - Math.SQRT1_2)) * glass.unit);

  return Math.max(margin + glassInset(glass), round);
}

/** How far from the top an item in the top's middle sits, for one margin down on a flat screen: past the bezel, since the glass doesn't bow there. */
export function topMiddleOffset(glass: Glass, margin: number): number {
  return glass.curved ? margin + Math.ceil(CRT_BEZEL * glass.unit) : margin;
}

/**
 * How far the top row's buttons move down, for a row whose left end is seen
 * at x and whose top is margin down on a flat screen: half the inset where
 * that clears the glass's edge well, since a phone has little room, and the
 * whole inset where the round corner needs it.
 */
export function topRowInset(glass: Glass, x: number, margin: number): number {
  const inset = glassInset(glass);
  const half = Math.ceil(inset / 2);

  return offGlass(glass, x, margin + half) <= -half / 4 ? half : inset;
}

/**
 * How far the panel under the top row moves down so the row, lowered onto
 * the glass, keeps gap above it: nothing while the row's bottom is clear of
 * the panel's top, which it is on a flat screen. All in the same pixels.
 */
export function panelDrop(glass: Glass, rowBottom: number, panelTop: number, gap: number): number {
  return glass.curved ? Math.max(0, rowBottom + gap - panelTop) : 0;
}

const SCRATCH: CanvasPoint = { x: 0, y: 0 };

/**
 * How far outside the glass the point seen at (x, y) is, in canvas pixels;
 * negative on the glass. The glass is the canvas with round corners, as the
 * shader draws it (dist in CRT_FRAGMENT). A flat screen is all glass.
 */
export function offGlass(glass: Glass, x: number, y: number): number {
  const edgeX = glass.halfX * glass.unit;
  const edgeY = glass.halfY * glass.unit;
  if (!glass.curved) {
    return Math.max(Math.abs(x - edgeX) - edgeX, Math.abs(y - edgeY) - edgeY);
  }
  const drawn = drawnAt(glass, x, y, SCRATCH);
  const corner = CRT_CORNER * glass.unit;
  const ex = Math.abs(drawn.x - edgeX) - (edgeX - corner);
  const ey = Math.abs(drawn.y - edgeY) - (edgeY - corner);

  return Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - corner;
}

/** A point on the canvas, in canvas pixels. */
export interface CanvasPoint {
  x: number;
  y: number;
}

/** How far into the bend a place is, signed: 0 across the flat middle, 1 at the edge. */
function bend(at: number, half: number, zone: number): number {
  const into = (Math.abs(at) - (half - zone)) / zone;

  return into <= 0 ? 0 : Math.sign(at) * into;
}

/**
 * Where the picture's point seen at (x, y) is drawn, written into out: the
 * mapping the shader draws by (CRT_FRAGMENT in scenes/crt.ts), so an aim
 * through it lands on what the player sees. Near a corner the answer lies
 * outside the canvas: that is the bezel.
 */
export function drawnAt(glass: Glass, x: number, y: number, out: CanvasPoint): CanvasPoint {
  if (!glass.curved) {
    out.x = x;
    out.y = y;

    return out;
  }
  const qx = (x / glass.unit - glass.halfX) * glass.growX;
  const qy = (y / glass.unit - glass.halfY) * glass.growY;
  const tx = bend(qx, glass.halfX, glass.zoneX);
  const ty = bend(qy, glass.halfY, glass.zoneY);
  out.x = (qx + glass.bow * tx * ty * ty + glass.halfX) * glass.unit;
  out.y = (qy + glass.bow * ty * tx * tx + glass.halfY) * glass.unit;

  return out;
}

/** The steps seenAt takes: each cuts the error to under a tenth, so the answer is exact to far below a pixel. */
const SEEN_STEPS = 8;

/** Where the picture's point drawn at (x, y) is seen, written into out: drawnAt the other way round. */
export function seenAt(glass: Glass, x: number, y: number, out: CanvasPoint): CanvasPoint {
  if (!glass.curved) {
    out.x = x;
    out.y = y;

    return out;
  }
  const sx = x / glass.unit - glass.halfX;
  const sy = y / glass.unit - glass.halfY;
  let qx = sx;
  let qy = sy;
  for (let i = 0; i < SEEN_STEPS; i++) {
    const tx = bend(qx, glass.halfX, glass.zoneX);
    const ty = bend(qy, glass.halfY, glass.zoneY);
    qx = sx - glass.bow * tx * ty * ty;
    qy = sy - glass.bow * ty * tx * tx;
  }
  out.x = (qx / glass.growX + glass.halfX) * glass.unit;
  out.y = (qy / glass.growY + glass.halfY) * glass.unit;

  return out;
}

/** The least light the swings are worked out for: below it they are at their full depth anyway. */
const LEAST_LIGHT = 0.001;

/** How far the mask swings a color channel of this linear light: its full depth, less where the peak would pass full light. */
export function maskSwing(light: number): number {
  return Math.min(CRT_MASK_DEPTH, 1 / Math.max(light, LEAST_LIGHT) - 1);
}

/** The scanlines' period in canvas pixels at the camera's zoom: one line for each row of art pixels, in whole pixels, and at least 2. */
export function linePeriod(zoom: number): number {
  return Math.max(2, Math.round(zoom));
}

/**
 * The scanlines' depth at the camera's zoom. Where the period is the zoom,
 * every row of art pixels has its own line. Elsewhere (a zoom of 1, or one
 * that isn't whole) a row of art falls now on a line's middle and now on
 * its gap as the camera scrolls, so the lines are much fainter there.
 */
export function lineDepth(zoom: number): number {
  return linePeriod(zoom) === zoom ? CRT_LINE_DEPTH : CRT_LINE_DEPTH * CRT_LINE_DEPTH_OFF_GRID;
}

/**
 * The scanlines' depth for the strong look (#600, decision 12) at the
 * camera's zoom: the depth at which the darkest row of a line keeps
 * CRT_STRONG_GAP of a dim pixel's light. The wave is read once a canvas row,
 * and its darkest row is not as dark at every period: with three rows a
 * line it only reaches half the depth, so the depth is larger there. Off
 * the art's grid the lines are as much fainter as lineDepth's.
 */
export function strongLineDepth(zoom: number): number {
  const period = linePeriod(zoom);
  let darkest = 0;
  for (let row = 0; row < period; row++) {
    darkest = Math.min(darkest, Math.cos((2 * Math.PI * row) / period));
  }
  const depth = (1 - CRT_STRONG_GAP) / -darkest;

  return period === zoom ? depth : depth * CRT_LINE_DEPTH_OFF_GRID;
}

/** The least a line of the strong look swings, however bright the pixel, at the camera's zoom: as much fainter off the art's grid as the depth, so a bright star doesn't twinkle there either. */
export function strongLineFloor(zoom: number): number {
  return linePeriod(zoom) === zoom ? CRT_STRONG_FLOOR : CRT_STRONG_FLOOR * CRT_LINE_DEPTH_OFF_GRID;
}

/**
 * How far a scanline of this depth swings a color channel of this linear
 * light, under the mask: its full depth, less where the peak would pass
 * full light, and none at full light. With a floor it never swings less
 * than that: the lines stay on bright things, whose peaks then clip.
 */
export function lineSwing(light: number, depth: number, floor = 0): number {
  return Math.min(depth, Math.max(floor, 1 / (Math.max(light, LEAST_LIGHT) * (1 + maskSwing(light))) - 1));
}

/**
 * The linear light after the glow is laid over it: glow is the blurred
 * bright part of the picture, in linear light. It is laid over like light
 * on light, so it brightens the dark gaps most and never passes full light.
 */
export function withGlow(light: number, glow: number, amount: number): number {
  const lit = Math.min(light, 1);

  return 1 - (1 - lit) * (1 - Math.min(1, amount * glow));
}

/**
 * The linear light the screen shows for a channel of this linear light, on
 * canvas row and column, with scanlines of this depth every linePx rows and the mask
 * every maskPx columns; phase is the channel's place in the mask, 0, 1/3 or
 * 2/3. The shader draws by the same sums (CRT_FRAGMENT in scenes/crt.ts).
 * Both waves average to nothing over a whole period, so the light is moved
 * between rows and columns, not lost; only with a floor does a bright
 * line's peak clip at full light.
 */
export function shownLight(light: number, depth: number, row: number, linePx: number, column: number, maskPx: number, phase: number, floor = 0): number {
  const line = Math.cos((2 * Math.PI * row) / linePx);
  const stripe = Math.cos(2 * Math.PI * (column / maskPx + phase));

  const shown = light * (1 + lineSwing(light, depth, floor) * line) * (1 + maskSwing(light) * stripe);

  return floor > 0 ? Math.min(1, shown) : shown;
}
