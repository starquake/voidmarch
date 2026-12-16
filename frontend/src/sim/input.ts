import { normalize } from './math.ts';

/** Ship-relative: W thrusts toward the aim. Screen-relative: W moves up the screen. */
export const CONTROL_MODES = ['ship', 'screen'] as const;
export type ControlMode = (typeof CONTROL_MODES)[number];

/** Raw controls for one tick: WASD, the pointer in world space, and the fire button; a touch stick gives an analog move instead of the keys (#180). */
export interface InputSnapshot {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  moveX?: number;
  moveY?: number;
  pointerX: number;
  pointerY: number;
  fire: boolean;
}

/** What the ship is told to do for one tick. move is unit length or zero. */
export interface ShipCommand {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fire: boolean;
}

/** Turns held keys, or an analog stick capped at full length, into a movement, so diagonals are no faster. */
export function toCommand(input: InputSnapshot): ShipCommand {
  const move =
    input.moveX === undefined || input.moveY === undefined
      ? normalize(Number(input.right) - Number(input.left), Number(input.down) - Number(input.up))
      : capped(input.moveX, input.moveY);

  return { moveX: move.x, moveY: move.y, aimX: input.pointerX, aimY: input.pointerY, fire: input.fire };
}

/** x, y shortened to length 1 when longer. */
function capped(x: number, y: number): { x: number; y: number } {
  const length = Math.hypot(x, y);

  return length > 1 ? { x: x / length, y: y / length } : { x, y };
}

/** A point on the screen, in the game's pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * The drawn crosshair after the locked mouse moved by movementX, movementY
 * (CSS pixels, as the browser reports them), with scale game pixels to a CSS
 * pixel, kept inside a view of width by height.
 */
export function moveCrosshair(at: ScreenPoint, movementX: number, movementY: number, scale: number, width: number, height: number): ScreenPoint {
  return {
    x: clamp(at.x + movementX * scale, 0, Math.max(0, width - 1)),
    y: clamp(at.y + movementY * scale, 0, Math.max(0, height - 1)),
  };
}

/** The point at the same place in a view resized from width by height to toWidth by toHeight, so the crosshair stays where the mouse is (#408). */
export function rescalePoint(at: ScreenPoint, width: number, height: number, toWidth: number, toHeight: number): ScreenPoint {
  if (width <= 0 || height <= 0) {
    return at;
  }

  return { x: (at.x * toWidth) / width, y: (at.y * toHeight) / height };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}
