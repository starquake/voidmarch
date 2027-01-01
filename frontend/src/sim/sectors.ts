import { GRID_RINGS, RING_FACTIONS, SECTOR_RADIUS, type EnemyFaction } from './rules.gen.ts';
import { RING_TINTS } from './tuning.ts';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SQRT3 = Math.sqrt(3);

/** A sector in axial coordinates, as the Go sim keeps it (#117): home is (0, 0). */
interface Hex {
  q: number;
  r: number;
}

function ring({ q, r }: Hex): number {
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}

function hexName({ q, r }: Hex): string {
  const row = r + (q - (q & 1)) / 2 + GRID_RINGS;

  return `${LETTERS.charAt(q + GRID_RINGS)}${String(row + 1)}`;
}

/** A sector's axial coordinates, as the Go sim keeps them; undefined off the grid. */
export function sectorAxial(name: string): Hex | undefined {
  return parseHex(name);
}

function parseHex(name: string): Hex | undefined {
  const col = LETTERS.indexOf(name.charAt(0));
  const row = Number(name.slice(1)) - 1;
  if (col < 0 || !/^[1-9]\d*$/.test(name.slice(1))) {
    return undefined;
  }
  const q = col - GRID_RINGS;
  const hex = { q, r: row - GRID_RINGS - (q - (q & 1)) / 2 };

  return ring(hex) <= GRID_RINGS ? hex : undefined;
}

function hexCenter({ q, r }: Hex): { x: number; y: number } {
  return { x: SECTOR_RADIUS * 1.5 * q, y: SECTOR_RADIUS * SQRT3 * (r + q / 2) };
}

/**
 * The sectors that can show in a view of the world, a rectangle in world
 * pixels: those whose circle through the corners reaches into it.
 */
export function sectorsInView(view: { left: number; top: number; right: number; bottom: number }): string[] {
  return SECTOR_NAMES.filter((name) => {
    const c = hexCenter(parseHex(name) ?? { q: 0, r: 0 });
    const dx = Math.max(view.left - c.x, 0, c.x - view.right);
    const dy = Math.max(view.top - c.y, 0, c.y - view.bottom);

    return dx * dx + dy * dy <= SECTOR_RADIUS * SECTOR_RADIUS;
  });
}

/** The name of the sector (x, y) is in ("D4"), as the Go sim names it; undefined outside the grid. */
export function sectorName(x: number, y: number): string | undefined {
  const q = ((2 / 3) * x) / SECTOR_RADIUS;
  const r = (-x / 3 + (SQRT3 * y) / 3) / SECTOR_RADIUS;
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }
  const hex = { q: rq + 0, r: rr + 0 };

  return ring(hex) <= GRID_RINGS ? hexName(hex) : undefined;
}

/** How far the grid reaches from home's center, to its outer corners across and its outer sides down. */
export const GRID_EXTENT = { x: SECTOR_RADIUS * (1.5 * GRID_RINGS + 1), y: SECTOR_RADIUS * SQRT3 * (GRID_RINGS + 0.5) };

/** A sector's ring: 0 for home, 1 for the six around it, and so on; undefined off the grid. */
export function sectorRing(name: string): number | undefined {
  const hex = parseHex(name);

  return hex === undefined ? undefined : ring(hex);
}

/** Every sector's name, home and the rings around it. */
export const SECTOR_NAMES: readonly string[] = (() => {
  const names: string[] = [];
  for (let q = -GRID_RINGS; q <= GRID_RINGS; q++) {
    for (let r = -GRID_RINGS; r <= GRID_RINGS; r++) {
      if (ring({ q, r }) <= GRID_RINGS) {
        names.push(hexName({ q, r }));
      }
    }
  }

  return names;
})();

/** The home planet's sector, the middle one. */
export const HOME_SECTOR = sectorName(0, 0) ?? '';

/** What a sector is to the HUD: home, or cleared or hostile; just "unknown" offline. */
export type SectorState = 'home' | 'cleared' | 'hostile' | 'closed' | 'unknown';

/** Which sectors are open (#123), as the server says: the rings up to openRings, 0 for all, and those opened on their own. */
export interface Frontier {
  openRings: number;
  opened: ReadonlySet<string>;
}

/** Every sector open: offline, and before the server says otherwise. */
export const ALL_OPEN: Frontier = { openRings: 0, opened: new Set() };

/** Whether ships may fly in the named sector, as the Go sim's Frontier.Open says. */
export function sectorOpen(name: string, frontier: Frontier): boolean {
  const ring = sectorRing(name);

  return ring !== undefined && (frontier.openRings === 0 || ring <= frontier.openRings || frontier.opened.has(name));
}

/** The sides where an open sector meets a closed one, to draw as the closed rings' edge (#123). */
export function closedEdges(frontier: Frontier): { a: { x: number; y: number }; b: { x: number; y: number } }[] {
  const edges: { a: { x: number; y: number }; b: { x: number; y: number } }[] = [];
  for (const name of SECTOR_NAMES) {
    if (sectorOpen(name, frontier)) {
      continue;
    }
    const center = sectorCenter(name) ?? { x: 0, y: 0 };
    const corners = sectorCorners(name);
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length] ?? a;
      const side = ((2 * i + 1) * Math.PI) / 6;
      const across = sectorName(center.x + SQRT3 * SECTOR_RADIUS * Math.cos(side), center.y + SQRT3 * SECTOR_RADIUS * Math.sin(side));
      if (across !== undefined && sectorOpen(across, frontier)) {
        edges.push({ a, b });
      }
    });
  }

  return edges;
}

export function sectorState(name: string, cleared: ReadonlySet<string> | undefined, frontier: Frontier = ALL_OPEN): SectorState {
  if (name === HOME_SECTOR) {
    return 'home';
  }
  if (!sectorOpen(name, frontier)) {
    return 'closed';
  }
  if (cleared === undefined) {
    return 'unknown';
  }

  return cleared.has(name) ? 'cleared' : 'hostile';
}

/** The HUD's sector line: "Sector B3 · hostile". */
export function sectorLine(x: number, y: number, cleared: ReadonlySet<string> | undefined, frontier: Frontier = ALL_OPEN): string {
  const name = sectorName(x, y);
  if (name === undefined) {
    return '';
  }
  const state = sectorState(name, cleared, frontier);

  return state === 'unknown' ? `Sector ${name}` : `Sector ${name} · ${state}`;
}

/** A sector's six corners, clockwise from its right one, in world pixels. */
export function sectorCorners(name: string): { x: number; y: number }[] {
  const hex = parseHex(name);
  if (hex === undefined) {
    return [];
  }
  const center = hexCenter(hex);

  return Array.from({ length: 6 }, (_, i) => ({
    x: center.x + SECTOR_RADIUS * Math.cos((i * Math.PI) / 3),
    y: center.y + SECTOR_RADIUS * Math.sin((i * Math.PI) / 3),
  }));
}

/** Where a sector's middle is, in world pixels. */
export function sectorCenter(name: string): { x: number; y: number } | undefined {
  const hex = parseHex(name);

  return hex === undefined ? undefined : hexCenter(hex);
}

/** How far the screen's safe area sits in from each edge, in the same pixels as the screen. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Where the mission arrow sits on a width by height screen, margin in from
 * the edge of its safe area (#549), and which way it points: toward target's
 * middle from the ship at the center (#101). Undefined while the ship is in
 * the target sector.
 */
export function missionArrow(
  ship: { x: number; y: number },
  target: string,
  width: number,
  height: number,
  margin: number,
  insets: Insets = NO_INSETS,
): { x: number; y: number; angle: number } | undefined {
  const center = sectorCenter(target);
  if (center === undefined || sectorName(ship.x, ship.y) === target) {
    return undefined;
  }
  const angle = Math.atan2(center.y - ship.y, center.x - ship.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // The ship stays in the screen's middle, so the reach to each side is set by that side's inset alone.
  const reachX = (cos >= 0 ? width / 2 - insets.right : width / 2 - insets.left) - margin;
  const reachY = (sin >= 0 ? height / 2 - insets.bottom : height / 2 - insets.top) - margin;
  const scale = Math.min(reachX / Math.max(Math.abs(cos), 1e-9), reachY / Math.max(Math.abs(sin), 1e-9));

  return { x: width / 2 + cos * scale, y: height / 2 + sin * scale, angle };
}

/** A rectangle on the screen, in the same pixels as the screen. */
export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Whether two boxes come closer than gap: overlap, or touch with less than gap between them. */
export function boxesMeet(a: ScreenBox, b: ScreenBox, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

/** The line an edge arrow runs along on a width by height screen: margin in from the edge of its safe area, as missionArrow places it. */
export function arrowEdge(width: number, height: number, margin: number, insets: Insets = NO_INSETS): ScreenBox {
  const x = insets.left + margin;
  const y = insets.top + margin;

  return { x, y, width: width - insets.right - margin - x, height: height - insets.bottom - margin - y };
}

/**
 * What an edge arrow draws at (x, y), as one box: the arrow, size from its
 * middle each way, and its label, offset arrow lengths in from it, the way
 * it points away from angle.
 */
export function arrowFootprint(angle: number, size: number, offset: number, label: { width: number; height: number }): (x: number, y: number) => ScreenBox {
  const dx = -Math.cos(angle) * size * offset;
  const dy = -Math.sin(angle) * size * offset;

  return (x, y) => {
    const left = Math.min(x - size, x + dx - label.width / 2);
    const top = Math.min(y - size, y + dy - label.height / 2);
    const right = Math.max(x + size, x + dx + label.width / 2);
    const bottom = Math.max(y + size, y + dy + label.height / 2);

    return { x: left, y: top, width: right - left, height: bottom - top };
  };
}

/**
 * Where an edge arrow goes so that it and its label stay clear of the HUD
 * (#606, after the test of #611): from at, along the line it runs on (edge),
 * to the nearest spot, in steps, where its footprint keeps gap from every
 * box in hud. It still points the same way. With no such spot, it stays at at.
 */
export function clearOfHud(
  at: { x: number; y: number; angle: number },
  edge: ScreenBox,
  footprint: (x: number, y: number) => ScreenBox,
  hud: readonly ScreenBox[],
  step: number,
  gap: number,
): { x: number; y: number; angle: number } {
  const boxes = hud.filter((b) => b.width > 0 && b.height > 0);
  const { width: w, height: h } = edge;
  if (boxes.length === 0 || w <= 0 || h <= 0 || step <= 0) {
    return at;
  }
  const around = 2 * (w + h);
  const point = (t: number): { x: number; y: number } => {
    const d = ((t % around) + around) % around;
    if (d < w) {
      return { x: edge.x + d, y: edge.y };
    }
    if (d < w + h) {
      return { x: edge.x + w, y: edge.y + d - w };
    }
    if (d < 2 * w + h) {
      return { x: edge.x + w - (d - w - h), y: edge.y + h };
    }

    return { x: edge.x, y: edge.y + h - (d - 2 * w - h) };
  };
  const clamp = (v: number, max: number): number => Math.min(Math.max(v, 0), max);
  const sides = [
    { gap: Math.abs(at.y - edge.y), t: clamp(at.x - edge.x, w) },
    { gap: Math.abs(at.x - edge.x - w), t: w + clamp(at.y - edge.y, h) },
    { gap: Math.abs(at.y - edge.y - h), t: w + h + clamp(edge.x + w - at.x, w) },
    { gap: Math.abs(at.x - edge.x), t: 2 * w + h + clamp(edge.y + h - at.y, h) },
  ];
  const start = sides.reduce((best, side) => (side.gap < best.gap ? side : best)).t;
  const clear = (t: number): { x: number; y: number } | undefined => {
    const p = point(t);
    const box = footprint(p.x, p.y);

    return boxes.some((b) => boxesMeet(box, b, gap)) ? undefined : p;
  };
  for (let k = 0; k * step <= around / 2; k++) {
    const p = clear(start + k * step) ?? clear(start - k * step);
    if (p !== undefined) {
      return { ...p, angle: at.angle };
    }
  }

  return at;
}

/**
 * The sector the gold mission arrow points at: none while the arrow of the
 * event shown points there too, red for an attack to defend (#409) or blue
 * for a ship that needs help (#606), so two labels never sit on one spot.
 */
export function goldArrowSector(mission: string | undefined, event: { sector: string } | undefined): string | undefined {
  return mission === event?.sector ? undefined : mission;
}

/** The faction holding a sector, by its ring (#136); the Kla'ed off the grid. */
export function sectorFaction(name: string): EnemyFaction {
  const ring = sectorRing(name);

  return (ring === undefined ? undefined : RING_FACTIONS[ring]) ?? 'klaed';
}

/** The gold arrow's label: it points at the squadron's mission (#606, decision 10). */
export function missionArrowLabel(sector: string): string {
  return `Mission ${sector}`;
}

/**
 * Whether the news of the mission waits: the first mission's news on a page
 * waits while an intro screen is open, the first visit's or one F1 opened,
 * so it is seen before the gold arrow's hint. Later news shows over every
 * screen (#606, decisions 15 and 23).
 */
export function missionNewsWaits(firstTold: boolean, introOpen: boolean): boolean {
  return !firstTold && introOpen;
}

/** The lines that announce a new mission (#101), or one to defend a sector under attack (#409): what it is, and why to go (#606). */
export function missionBanner(sector: string, defend = false): string[] {
  return defend
    ? [`Your squadron's mission: defend sector ${sector}`, 'Stop the enemies, or we lose the sector.']
    : [`Your squadron's mission: clear sector ${sector}`, 'Reward: a new part for everyone.'];
}

/** The lines that announce the squadron's mission is done, what its fighters did (#167), and the part it gave this player, if any. */
export function missionCompleteBanner(sector: string, part: string | undefined, stats?: string): string[] {
  const lines = [`Mission complete: sector ${sector} cleared`];
  if (stats !== undefined) {
    lines.push(stats);
  }
  if (part !== undefined) {
    lines.push(`Reward: ${part}`);
  }

  return lines;
}

const WHITE = 0xffffff;
const CHANNELS = [16, 8, 0] as const;
const CHANNEL_MAX = 0xff;

/** The background's tint at (x, y): its ring's, white off the grid. */
export function ringTint(x: number, y: number): number {
  const name = sectorName(x, y);
  const ring = name === undefined ? undefined : sectorRing(name);

  return (ring === undefined ? undefined : RING_TINTS[ring]) ?? WHITE;
}

/** Color a faded toward b by t of the way, channel by channel; any t above 0 moves a channel at least one step, so a slow fade still arrives. */
export function fadeColor(a: number, b: number, t: number): number {
  const share = Math.min(1, Math.max(0, t));
  let out = 0;
  for (const shift of CHANNELS) {
    const from = (a >> shift) & CHANNEL_MAX;
    const to = (b >> shift) & CHANNEL_MAX;
    const step = (to - from) * share;
    const moved = share > 0 && Math.abs(step) < 1 ? from + Math.sign(to - from) : Math.round(from + step);
    out |= moved << shift;
  }

  return out;
}
