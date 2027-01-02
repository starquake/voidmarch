import { GRID_EXTENT, HOME_SECTOR, SECTOR_NAMES, sectorCenter, sectorCorners, sectorName, sectorOpen, sectorRing, type Frontier } from './sectors.ts';
import {
  EVENT_COLOR,
  MAP_CLEARED_COLOR,
  MAP_CLOSED_COLOR,
  MAP_HOME_COLOR,
  MAP_HOSTILE_COLORS,
  MAP_OTHER_MISSION_COLOR,
  MINIMAP_INSET_PX,
  MINIMAP_WIDTH_PX,
  MISSION_COLOR,
} from './tuning.ts';

/** Where a map sits on screen: its middle, and screen pixels per world pixel. */
export interface MapLayout {
  x: number;
  y: number;
  scale: number;
}

interface Point {
  x: number;
  y: number;
}

/** A squadron's mission, as the squadron list names it (#101). */
export interface MapMission {
  squadron: string;
  sector: string;
  own: boolean;
}

/** What the maps show (#100): the client's own view of the world. */
export interface MapState {
  cleared: ReadonlySet<string>;
  /** Which sectors are open (#123). */
  frontier: Frontier;
  /** Where the Frigates still up are. */
  frigates: readonly Point[];
  /** Where the Dreadnought is while it's awake (#124). */
  dreadnoughts: readonly Point[];
  /** Where the Battlecruisers still up are (#94). */
  battlecruisers: readonly Point[];
  missions: readonly MapMission[];
  /** The sector under attack, if any (#102). */
  attack: string | undefined;
  you: Point;
  squadmates: readonly (Point & { color: number })[];
  /** The parts ships dropped that this player can bring back, in the tier's color (#413). */
  dropped: readonly (Point & { color: number })[];
}

export interface DrawnSector {
  name: string;
  center: Point;
  corners: Point[];
  fill: number;
  /** The mission outline's color, if a squadron is sent here. */
  outline: number | undefined;
}

export interface DrawnMap {
  sectors: DrawnSector[];
  frigates: Point[];
  dreadnoughts: Point[];
  battlecruisers: Point[];
  you: Point;
  squadmates: (Point & { color: number })[];
  dropped: (Point & { color: number })[];
}

/** The layout that fits the whole grid width pixels wide, centered on (x, y). */
export function layoutForWidth(x: number, y: number, width: number): MapLayout {
  return { x, y, scale: width / (2 * GRID_EXTENT.x) };
}

/** The layout that fits the whole grid height pixels tall, centered on (x, y). */
export function layoutForHeight(x: number, y: number, height: number): MapLayout {
  return { x, y, scale: height / (2 * GRID_EXTENT.y) };
}

/** The minimap's layout on a screen width device pixels wide, in from its top right corner. */
export function minimapLayout(width: number, dpr: number): MapLayout {
  const miniWidth = MINIMAP_WIDTH_PX * dpr;
  const inset = MINIMAP_INSET_PX * dpr;
  const miniHeight = mapSize(layoutForWidth(0, 0, miniWidth)).height;

  return layoutForWidth(width - inset - miniWidth / 2, inset + miniHeight / 2, miniWidth);
}

/** How big the grid is drawn at this layout, in screen pixels. */
export function mapSize(layout: MapLayout): { width: number; height: number } {
  return { width: 2 * GRID_EXTENT.x * layout.scale, height: 2 * GRID_EXTENT.y * layout.scale };
}

const toScreen = (layout: MapLayout, p: Point): Point => ({ x: layout.x + p.x * layout.scale, y: layout.y + p.y * layout.scale });

/** A sector's fill: home blue, cleared green, hostile red darker by ring; flashing while attacked. */
export function sectorFill(name: string, state: MapState, flash: boolean): number {
  if (flash && state.attack === name) {
    return EVENT_COLOR;
  }
  if (!sectorOpen(name, state.frontier)) {
    return MAP_CLOSED_COLOR;
  }
  if (name === HOME_SECTOR) {
    return MAP_HOME_COLOR;
  }
  if (state.cleared.has(name)) {
    return MAP_CLEARED_COLOR;
  }
  const ring = sectorRing(name) ?? 0;

  return MAP_HOSTILE_COLORS[Math.min(ring, MAP_HOSTILE_COLORS.length - 1)] ?? EVENT_COLOR;
}

/** Everything to draw for a map at layout; flash is the attack flash's phase. */
export function drawnMap(state: MapState, layout: MapLayout, flash: boolean): DrawnMap {
  const outlines = new Map<string, number>();
  for (const m of state.missions) {
    if (m.own || !outlines.has(m.sector)) {
      outlines.set(m.sector, m.own ? MISSION_COLOR : MAP_OTHER_MISSION_COLOR);
    }
  }
  const sectors = SECTOR_NAMES.map((name) => ({
    name,
    center: toScreen(layout, sectorCenter(name) ?? { x: 0, y: 0 }),
    corners: sectorCorners(name).map((c) => toScreen(layout, c)),
    fill: sectorFill(name, state, flash),
    outline: outlines.get(name),
  }));
  const bySector = (points: readonly Point[]): Point[] =>
    [...new Set(points.flatMap((p) => sectorName(p.x, p.y) ?? []))].map((name) => toScreen(layout, sectorCenter(name) ?? { x: 0, y: 0 }));
  const frigates = bySector(state.frigates);
  const dreadnoughts = bySector(state.dreadnoughts);
  const battlecruisers = bySector(state.battlecruisers);

  return {
    sectors,
    frigates,
    dreadnoughts,
    battlecruisers,
    you: toScreen(layout, state.you),
    squadmates: state.squadmates.map((s) => ({ ...toScreen(layout, s), color: s.color })),
    dropped: state.dropped.map((d) => ({ ...toScreen(layout, d), color: d.color })),
  };
}

/** What a map's hexagons look like, without the markers: equal keys draw the same grid (#265). */
export function gridKey(drawn: DrawnMap): string {
  return drawn.sectors.map((s) => `${String(s.center.x)},${String(s.center.y)}:${String(s.fill)}:${String(s.outline ?? '')}`).join(' ');
}

/** The sector under a screen point at layout, for a click on the full map. */
export function sectorAtScreen(layout: MapLayout, x: number, y: number): string | undefined {
  return sectorName((x - layout.x) / layout.scale, (y - layout.y) / layout.scale);
}

/** Whether a squadron can be sent to the sector: on the grid, open, not home, and not cleared or else under attack (#409). */
export function canPick(name: string | undefined, cleared: ReadonlySet<string>, frontier: Frontier, attack?: string): name is string {
  return name !== undefined && name !== HOME_SECTOR && (!cleared.has(name) || name === attack) && sectorOpen(name, frontier);
}

/** The full map's title: the map's name, ring 1's progress, and how to close the map with keys or on touch. */
export function mapTitle(mapName: string, cleared: ReadonlySet<string>, touch: boolean): string {
  const ringOne = SECTOR_NAMES.filter((name) => sectorRing(name) === 1);
  const done = ringOne.filter((name) => cleared.has(name)).length;
  const title = mapName === '' ? 'SECTORS' : mapName.toUpperCase();

  return `${title}  ·  ${String(done)} of ${String(ringOne.length)} ring-1 sectors cleared  ·  ${touch ? 'Tap beside it to close' : 'M or Esc closes'}`;
}

/** The line under the minimap: each squadron's mission. */
export function missionsLine(missions: readonly MapMission[]): string {
  return missions.map((m) => `${m.squadron} → ${m.sector}`).join(' · ');
}

/** The full map's legend, then how to pick a mission. */
export function mapLegend(missions: readonly MapMission[], dreadnought = false, battlecruiser = false, dropped = false, touch = false): string[] {
  const own = missions.find((m) => m.own);
  const sent = missions.map((m) => `■ ${m.squadron}${m.own ? ' (you)' : ''}: ${m.sector}`);
  const bosses = ['▲ Frigate', ...(battlecruiser ? ['▲ Battlecruiser'] : []), ...(dreadnought ? ['▲ Dreadnought'] : [])];

  return [
    [...sent, ...bosses, '● you', '● squadmate', ...(dropped ? ['◆ dropped part'] : [])].join('     '),
    own === undefined ? '' : `${touch ? 'Tap' : 'Click'} an uncleared sector to send ${own.squadron} there.`,
  ];
}
