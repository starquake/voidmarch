import {
  BOSS_BLAST_SPREAD,
  BOSS_CHAIN_BLASTS,
  BOSS_CHAIN_S,
  BOSS_FLASH_ALPHA,
  BOSS_FLASH_FADE_S,
  BOSS_FLASH_RISE_S,
  PIECE_CARRY,
  PIECE_DRAG,
  PIECE_FADE_S,
  PIECE_LIFE_S,
  PIECE_MIN_FILL,
  PIECE_SPEED_MAX,
  PIECE_SPEED_MIN,
  PIECE_SPIN,
  PIECES_PER_ENEMY,
  SHOCKWAVE_ALPHA,
  SHOCKWAVE_BEND,
  SHOCKWAVE_RADIUS,
  SHOCKWAVE_S,
} from './tuning.ts';

/** A cell of a hull's picture that can fly off as a piece (#604): its rectangle in the frame, and its center's offset from the frame's. */
export interface PieceCell {
  x: number;
  y: number;
  width: number;
  height: number;
  dx: number;
  dy: number;
}

/** A frame of width x height cut into a grid of columns x rows, whole pixels, the last cells taking what's left. */
export function pieceCells(width: number, height: number, columns: number, rows: number): PieceCell[] {
  const cells: PieceCell[] = [];
  for (let row = 0; row < rows; row++) {
    const y = Math.floor((row * height) / rows);
    const h = Math.floor(((row + 1) * height) / rows) - y;
    for (let column = 0; column < columns; column++) {
      const x = Math.floor((column * width) / columns);
      const w = Math.floor(((column + 1) * width) / columns) - x;
      cells.push({ x, y, width: w, height: h, dx: x + w / 2 - width / 2, dy: y + h / 2 - height / 2 });
    }
  }

  return cells;
}

/** Whether a cell holds enough of the hull to be a piece: alpha is the frame's alpha channel, one byte a pixel, rows of frameWidth. */
export function cellHoldsHull(alpha: ArrayLike<number>, frameWidth: number, cell: PieceCell): boolean {
  let covered = 0;
  for (let y = cell.y; y < cell.y + cell.height; y++) {
    for (let x = cell.x; x < cell.x + cell.width; x++) {
      if ((alpha[y * frameWidth + x] ?? 0) >= 128) {
        covered++;
      }
    }
  }

  return cell.width * cell.height > 0 && covered / (cell.width * cell.height) >= PIECE_MIN_FILL;
}

/**
 * The pieces a hull breaks into (#604): the box round its opaque pixels cut
 * into a grid, keeping the cells it covers enough of, placed in the frame.
 * alpha is the frame's alpha channel, one byte a pixel, rows of width.
 */
export function hullCells(alpha: ArrayLike<number>, width: number, height: number, columns: number, rows: number): PieceCell[] {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((alpha[y * width + x] ?? 0) >= 128) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) {
    return [];
  }

  return pieceCells(right - left + 1, bottom - top + 1, columns, rows)
    .map((cell) => {
      const x = cell.x + left;
      const y = cell.y + top;

      return { ...cell, x, y, dx: x + cell.width / 2 - width / 2, dy: y + cell.height / 2 - height / 2 };
    })
    .filter((cell) => cellHoldsHull(alpha, width, cell));
}

/** (dx, dy) turned by rotation, in radians. */
export function rotateOffset(dx: number, dy: number, rotation: number): { x: number; y: number } {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);

  return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
}

/** Where a hull is as it explodes: its center, velocity in px per second, and the rotation it's drawn at. */
export interface Hull {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
}

/** A piece as it leaves the hull. */
export interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  spin: number;
}

/** A piece of hull leaving from where cell is on it: out from the center, with the hull's velocity. random gives numbers in [0, 1). */
export function launchPiece(hull: Hull, cell: Pick<PieceCell, 'dx' | 'dy'>, random: () => number): Piece {
  const at = rotateOffset(cell.dx, cell.dy, hull.rotation);
  const out = Math.hypot(at.x, at.y) > 0 ? Math.atan2(at.y, at.x) : random() * 2 * Math.PI;
  const heading = out + (random() - 0.5);
  const speed = PIECE_SPEED_MIN + random() * (PIECE_SPEED_MAX - PIECE_SPEED_MIN);

  return {
    x: hull.x + at.x,
    y: hull.y + at.y,
    vx: hull.vx * PIECE_CARRY + Math.cos(heading) * speed,
    vy: hull.vy * PIECE_CARRY + Math.sin(heading) * speed,
    rotation: hull.rotation,
    spin: (random() * 2 - 1) * PIECE_SPIN,
  };
}

/** Where a piece is drawn t seconds after it left, or undefined once it's gone. */
export function pieceAt(piece: Piece, t: number): { x: number; y: number; rotation: number; alpha: number } | undefined {
  if (t >= PIECE_LIFE_S) {
    return undefined;
  }
  const s = Math.max(t, 0);
  const travel = (1 - Math.exp(-PIECE_DRAG * s)) / PIECE_DRAG;

  return {
    x: piece.x + piece.vx * travel,
    y: piece.y + piece.vy * travel,
    rotation: piece.rotation + piece.spin * s,
    alpha: Math.min(1, (PIECE_LIFE_S - s) / PIECE_FADE_S),
  };
}

/** The shockwave t seconds after it started (#604, decision 4): its radius and alpha, and how far it bends the picture, or undefined once it's gone. */
export function ringAt(t: number): { radius: number; alpha: number; bend: number } | undefined {
  if (t >= SHOCKWAVE_S) {
    return undefined;
  }
  const p = Math.max(t, 0) / SHOCKWAVE_S;
  const left = 1 - p;

  return { radius: SHOCKWAVE_RADIUS * (1 - left * left), alpha: SHOCKWAVE_ALPHA * left, bend: SHOCKWAVE_BEND * left };
}

/** How many pieces an enemy throws of the cells its hull was cut into: every one for a large ship, at most PIECES_PER_ENEMY for the rest. */
export function pieceCount(large: boolean, cells: number): number {
  return large ? cells : Math.min(cells, PIECES_PER_ENEMY);
}

/** A wave on the camera's view: center and radius in its pixels, y down, and how far it bends in them. */
export interface ScreenWave {
  x: number;
  y: number;
  radius: number;
  bend: number;
}

/** A wave centered at (x, y) in the world, at ring, on a camera whose view starts at view and that zooms by zoom. */
export function screenWave(x: number, y: number, ring: { radius: number; bend: number }, view: { x: number; y: number }, zoom: number): ScreenWave {
  return { x: (x - view.x) * zoom, y: (y - view.y) * zoom, radius: ring.radius * zoom, bend: ring.bend * zoom };
}

/**
 * A wave as the bend's shader takes it: in the pixels of its input, which
 * has scale of them per camera pixel and is height of them high, with y up
 * as GL has it.
 */
export function shaderWave(wave: ScreenWave, height: number, scale: number): [number, number, number, number] {
  return [wave.x * scale, height - wave.y * scale, wave.radius * scale, wave.bend * scale];
}

/** The boss's flash t seconds after it started: one rise and one fade, never a flicker (#604, decision 7). */
export function flashAt(t: number): number {
  if (t < 0 || t >= BOSS_FLASH_RISE_S + BOSS_FLASH_FADE_S) {
    return 0;
  }
  if (t < BOSS_FLASH_RISE_S) {
    return (BOSS_FLASH_ALPHA * t) / BOSS_FLASH_RISE_S;
  }
  const left = 1 - (t - BOSS_FLASH_RISE_S) / BOSS_FLASH_FADE_S;

  return BOSS_FLASH_ALPHA * left * left;
}

/** One small explosion over a boss's hull: when, in seconds after the kill, and where, in the hull's own frame. */
export interface Blast {
  at: number;
  dx: number;
  dy: number;
}

/** The small explosions over a hull of this radius before a boss goes (#604, decision 5), spread over the chain's time. */
export function bossBlasts(radius: number, random: () => number): Blast[] {
  const step = BOSS_CHAIN_S / BOSS_CHAIN_BLASTS;

  return Array.from({ length: BOSS_CHAIN_BLASTS }, (_, i) => {
    const angle = random() * 2 * Math.PI;
    const reach = Math.sqrt(random()) * radius * BOSS_BLAST_SPREAD;

    return { at: step * (i + random() * 0.5), dx: Math.cos(angle) * reach, dy: Math.sin(angle) * reach };
  });
}
