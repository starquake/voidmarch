import Phaser from 'phaser';

import {
  canPick,
  drawnMap,
  gridKey,
  layoutForHeight,
  layoutForWidth,
  mapLegend,
  mapSize,
  mapTitle,
  minimapLayout,
  missionsLine,
  sectorAtScreen,
  type DrawnMap,
  type MapLayout,
  type MapState,
} from '../sim/sectormap.ts';
import { SECTOR_NAMES, type Frontier } from '../sim/sectors.ts';
import { SECTOR_RADIUS } from '../sim/rules.gen.ts';
import {
  FULL_MAP_HEIGHT_PX,
  MAP_DEPTH,
  MAP_EDGE_COLOR,
  MAP_FILL_ALPHA,
  MINIMAP_FILL_ALPHA,
  MAP_FLASH_MS,
  MAP_FRIGATE_COLOR,
  MAP_MARGIN_PX,
  MAP_PANEL_ALPHA,
  MAP_PANEL_COLOR,
  MAP_YOU_COLOR,
  MINIMAP_WIDTH_PX,
  UI_FONT,
} from '../sim/tuning.ts';

const FONT_PX = 12;
const SMALL_FONT_PX = 11;
/** The full map's panel reaches this far past the grid, for its title and legend. */
const PANEL_PAD_X_PX = 60;
const PANEL_PAD_TOP_PX = 34;
const PANEL_PAD_BOTTOM_PX = 56;
const PANEL_CORNER_PX = 6;
/** The gap between the panel's edge or the grid and the title and legend. */
const TEXT_GAP_PX = 10;
/** Marker sizes as shares of a sector's drawn radius, with a floor in CSS pixels. */
const FRIGATE_SHARE = 0.3;
const FRIGATE_MIN_PX = 4;
const YOU_SHARE_OF_FRIGATE = 0.45;
const YOU_MIN_PX = 2;
const SQUADMATE_SHARE_OF_YOU = 0.8;
/** A dropped part's diamond, big enough to show around a ship's dot on it (#413). */
const DROPPED_SHARE_OF_YOU = 1.8;
/** How high above a sector's center its name sits, as a share of its radius. */
const NAME_LIFT_SHARE = 0.55;
/** The Dreadnought's marker against a Frigate's (#124), and a Battlecruiser's, between them (#94). */
const DREADNOUGHT_MARKER = 1.7;
const BATTLECRUISER_MARKER = 1.35;
/** The texture the minimap's hexagons are drawn into (#265). */
const MINIMAP_GRID_TEXTURE = 'minimap-grid';
/** Line widths in CSS pixels: the minimap's edges and mission outlines, and the full map's. */
const MINI_EDGE_PX = 1;
const MINI_OUTLINE_PX = 2;
const FULL_EDGE_PX = 2;
const FULL_OUTLINE_PX = 3;

/** The minimap in the top right and the full map on Tab (#100), drawn on the HUD camera. */
export class MapView {
  open = false;
  /**
   * The minimap's hexagons, drawn into a texture only when they change: Phaser
   * redraws a Graphics' every shape every frame (#265). The markers on top are
   * few, and stay a Graphics.
   */
  private readonly miniGrid: Phaser.Textures.DynamicTexture;
  private readonly miniGridImage: Phaser.GameObjects.Image;
  private readonly gridStamp: Phaser.GameObjects.Graphics;
  private miniGridKey = '';
  /** The minimap texture's size and its top left corner on screen. */
  private miniBox = { left: 0, top: 0, width: 2, height: 2 };
  private readonly mini: Phaser.GameObjects.Graphics;
  private readonly miniLabel: Phaser.GameObjects.Text;
  private readonly full: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly legend: Phaser.GameObjects.Text;
  private readonly names: Phaser.GameObjects.Text[];
  private miniLayout: MapLayout = layoutForWidth(0, 0, MINIMAP_WIDTH_PX);
  private fullLayout: MapLayout = layoutForHeight(0, 0, FULL_MAP_HEIGHT_PX);
  private dpr = 1;
  /** Whether the player uses touch, for how the full map says to close it and pick a sector. */
  private readonly touch: boolean;

  constructor(scene: Phaser.Scene, touch: boolean, hideFromWorld: (objects: Phaser.GameObjects.GameObject[]) => void) {
    this.touch = touch;
    const text = (size: number): Phaser.GameObjects.Text =>
      scene.add
        .text(0, 0, '', { fontFamily: UI_FONT, fontSize: `${String(size)}px`, color: '#d8f8ff', align: 'center' })
        .setShadow(1, 1, '#000000', 0);
    const grid = scene.textures.addDynamicTexture(MINIMAP_GRID_TEXTURE, this.miniBox.width, this.miniBox.height);
    if (grid === null) {
      throw new Error('the minimap texture could not be made');
    }
    this.miniGrid = grid;
    this.miniGridImage = scene.add.image(0, 0, grid).setOrigin(0, 0).setVisible(false);
    this.gridStamp = scene.make.graphics({}, false);
    this.mini = scene.add.graphics();
    this.miniLabel = text(SMALL_FONT_PX).setOrigin(0.5, 0);
    this.full = scene.add.graphics();
    this.title = text(FONT_PX).setOrigin(0.5, 0);
    this.legend = text(FONT_PX).setOrigin(0.5, 0);
    // Made with the map, not when it first opens: each text is measured and sent to the GPU as it's made (#471).
    this.names = SECTOR_NAMES.map((name) =>
      text(SMALL_FONT_PX)
        .setText(name)
        .setOrigin(0.5)
        .setDepth(MAP_DEPTH + 1),
    );
    const objects: Phaser.GameObjects.GameObject[] = [this.miniGridImage, this.mini, this.miniLabel, this.full, this.title, this.legend, ...this.names];
    for (const o of [this.miniGridImage, this.mini, this.miniLabel, this.full, this.title, this.legend]) {
      o.setDepth(MAP_DEPTH);
    }
    this.setFullVisible(false);
    hideFromWorld(objects);
  }

  /** Places both maps for a screen of width by height device pixels. */
  resize(width: number, height: number, dpr: number): void {
    this.dpr = dpr;
    this.miniLayout = minimapLayout(width, dpr);
    this.placeMiniGrid();
    const miniBottom = this.miniLayout.y + mapSize(this.miniLayout).height / 2;
    this.miniLabel.setFontSize(SMALL_FONT_PX * dpr).setPosition(this.miniLayout.x, miniBottom + (MAP_MARGIN_PX * dpr) / 2);
    const fullHeight = Math.min(FULL_MAP_HEIGHT_PX * dpr, height - (PANEL_PAD_TOP_PX + PANEL_PAD_BOTTOM_PX) * dpr);
    this.fullLayout = layoutForHeight(width / 2, height / 2 - ((PANEL_PAD_BOTTOM_PX - PANEL_PAD_TOP_PX) * dpr) / 2, fullHeight);
    this.title.setFontSize(FONT_PX * dpr);
    this.legend.setFontSize(FONT_PX * dpr);
    for (const name of this.names) {
      name.setFontSize(SMALL_FONT_PX * dpr);
    }
  }

  /** Where the full map's grid sits. */
  get layout(): MapLayout {
    return this.fullLayout;
  }

  /** Opens or closes the full map. */
  toggle(): void {
    this.open = !this.open;
    this.setFullVisible(this.open);
  }

  close(): void {
    this.open = false;
    this.setFullVisible(false);
  }

  /** Draws both maps; nothing when there's no state, offline. */
  draw(state: MapState | undefined, mapName: string, nowMs: number): void {
    this.mini.clear();
    this.full.clear();
    if (state === undefined) {
      this.miniLabel.setText('');
      this.miniGridImage.setVisible(false);
      this.close();

      return;
    }
    const flash = Math.floor(nowMs / MAP_FLASH_MS) % 2 === 0;
    // Drawn in the texture's own pixels; the markers' Graphics sits where the texture does.
    const local = { x: this.miniBox.width / 2, y: this.miniBox.height / 2, scale: this.miniLayout.scale };
    const mini = drawnMap(state, local, flash);
    this.drawMiniGrid(mini);
    this.drawMarkers(this.mini, mini, local);
    this.miniLabel.setText(missionsLine(state.missions));
    if (!this.open) {
      return;
    }
    const drawn = drawnMap(state, this.fullLayout, flash);
    const size = mapSize(this.fullLayout);
    const top = this.fullLayout.y - size.height / 2 - PANEL_PAD_TOP_PX * this.dpr;
    const bottom = this.fullLayout.y + size.height / 2 + PANEL_PAD_BOTTOM_PX * this.dpr;
    const halfWidth = size.width / 2 + PANEL_PAD_X_PX * this.dpr;
    this.full
      .fillStyle(MAP_PANEL_COLOR, MAP_PANEL_ALPHA)
      .fillRoundedRect(this.fullLayout.x - halfWidth, top, halfWidth * 2, bottom - top, PANEL_CORNER_PX * this.dpr);
    this.drawSectors(this.full, drawn, FULL_EDGE_PX, FULL_OUTLINE_PX, MAP_FILL_ALPHA);
    this.drawMarkers(this.full, drawn, this.fullLayout);
    this.drawNames(drawn);
    this.title.setText(mapTitle(mapName, state.cleared, this.touch)).setPosition(this.fullLayout.x, top + TEXT_GAP_PX * this.dpr);
    const legendY = this.fullLayout.y + size.height / 2 + TEXT_GAP_PX * this.dpr;
    this.legend.setText(mapLegend(state.missions, state.dreadnoughts.length > 0, state.battlecruisers.length > 0, state.dropped.length > 0, this.touch).join('\n')).setPosition(this.fullLayout.x, legendY);
  }

  /** Whether (x, y) is on the minimap, which a tap opens the full map from (#180). */
  onMinimap(x: number, y: number): boolean {
    return within(this.miniLayout, x, y);
  }

  /** Where the minimap and the line under it are drawn, in device pixels: the edge arrows keep clear of them (#606, after the test of #611). */
  minimapBoxes(): { x: number; y: number; width: number; height: number }[] {
    const { left, top, width, height } = this.miniBox;
    const line = this.miniLabel.visible && this.miniLabel.text !== '' ? [this.miniLabel.getBounds()] : [];

    return [{ x: left, y: top, width, height }, ...line.map(({ x, y, width: w, height: h }) => ({ x, y, width: w, height: h }))];
  }

  /** Whether (x, y) is on the open full map's grid, so a tap beside it closes it (#180). */
  onFull(x: number, y: number): boolean {
    return this.open && within(this.fullLayout, x, y);
  }

  /** The sector a click on the open full map picks as the mission, if it can be picked. */
  pick(x: number, y: number, cleared: ReadonlySet<string>, frontier: Frontier, attack: string | undefined): string | undefined {
    if (!this.open) {
      return undefined;
    }
    const name = sectorAtScreen(this.fullLayout, x, y);

    return canPick(name, cleared, frontier, attack) ? name : undefined;
  }

  /** Sizes the minimap's texture to the grid and its widest line, on whole pixels so it stays sharp. */
  private placeMiniGrid(): void {
    const size = mapSize(this.miniLayout);
    const pad = Math.ceil(MINI_OUTLINE_PX * this.dpr);
    const width = 2 * Math.ceil(size.width / 2 + pad);
    const height = 2 * Math.ceil(size.height / 2 + pad);
    const left = Math.round(this.miniLayout.x - width / 2);
    const top = Math.round(this.miniLayout.y - height / 2);
    this.miniBox = { left, top, width, height };
    this.miniGrid.setSize(width, height);
    this.miniGridImage.setPosition(left, top).setSizeToFrame();
    this.mini.setPosition(left, top);
  }

  /** Redraws the minimap's texture when its hexagons look different. */
  private drawMiniGrid(drawn: DrawnMap): void {
    this.miniGridImage.setVisible(true);
    const key = `${String(this.miniBox.width)}x${String(this.miniBox.height)} ${String(this.dpr)} ${gridKey(drawn)}`;
    if (key === this.miniGridKey) {
      return;
    }
    this.miniGridKey = key;
    this.drawSectors(this.gridStamp.clear(), drawn, MINI_EDGE_PX, MINI_OUTLINE_PX, MINIMAP_FILL_ALPHA);
    this.miniGrid.clear().draw(this.gridStamp).render();
  }

  private drawSectors(g: Phaser.GameObjects.Graphics, drawn: DrawnMap, edge: number, outline: number, fill: number): void {
    const scale = this.dpr;
    for (const s of drawn.sectors) {
      g.fillStyle(s.fill, fill);
      polygon(g, s.corners);
      g.fillPath();
      g.lineStyle(edge * scale, MAP_EDGE_COLOR, 1);
      polygon(g, s.corners);
      g.strokePath();
    }
    for (const s of drawn.sectors) {
      if (s.outline !== undefined) {
        g.lineStyle(outline * scale, s.outline, 1);
        polygon(g, s.corners);
        g.strokePath();
      }
    }
  }

  /** The Frigates, the Battlecruisers, the Dreadnought, dropped parts, your squadmates and you, over a map's hexagons. */
  private drawMarkers(g: Phaser.GameObjects.Graphics, drawn: DrawnMap, layout: MapLayout): void {
    const scale = this.dpr;
    const marker = Math.max(FRIGATE_MIN_PX * scale, SECTOR_RADIUS * layout.scale * FRIGATE_SHARE);
    g.fillStyle(MAP_FRIGATE_COLOR, 1);
    for (const f of drawn.frigates) {
      g.fillTriangle(f.x, f.y - marker, f.x - marker, f.y + marker, f.x + marker, f.y + marker);
    }
    const mid = marker * BATTLECRUISER_MARKER;
    for (const b of drawn.battlecruisers) {
      g.fillTriangle(b.x, b.y - mid, b.x - mid, b.y + mid, b.x + mid, b.y + mid);
    }
    const big = marker * DREADNOUGHT_MARKER;
    for (const d of drawn.dreadnoughts) {
      g.fillTriangle(d.x, d.y - big, d.x - big, d.y + big, d.x + big, d.y + big);
    }
    const dot = Math.max(YOU_MIN_PX * scale, marker * YOU_SHARE_OF_FRIGATE);
    const diamond = dot * DROPPED_SHARE_OF_YOU;
    for (const d of drawn.dropped) {
      g.fillStyle(d.color, 1);
      g.fillTriangle(d.x - diamond, d.y, d.x, d.y - diamond, d.x + diamond, d.y);
      g.fillTriangle(d.x - diamond, d.y, d.x, d.y + diamond, d.x + diamond, d.y);
    }
    for (const s of drawn.squadmates) {
      g.fillStyle(s.color, 1).fillCircle(s.x, s.y, dot * SQUADMATE_SHARE_OF_YOU);
    }
    g.fillStyle(MAP_YOU_COLOR, 1).fillCircle(drawn.you.x, drawn.you.y, dot);
  }

  private drawNames(drawn: DrawnMap): void {
    const lift = SECTOR_RADIUS * this.fullLayout.scale * NAME_LIFT_SHARE;
    drawn.sectors.forEach((s, i) => {
      this.names[i]?.setText(s.name).setPosition(s.center.x, s.center.y - lift).setVisible(true);
    });
  }

  private setFullVisible(visible: boolean): void {
    this.full.setVisible(visible);
    this.title.setVisible(visible);
    this.legend.setVisible(visible);
    for (const name of this.names) {
      name.setVisible(visible);
    }
  }
}

/** Traces a closed path through corners, ready to fill or stroke. */
export function polygon(g: Phaser.GameObjects.Graphics, corners: readonly { x: number; y: number }[]): Phaser.GameObjects.Graphics {
  const [first, ...rest] = corners;
  if (first === undefined) {
    return g.beginPath();
  }
  g.beginPath().moveTo(first.x, first.y);
  for (const c of rest) {
    g.lineTo(c.x, c.y);
  }

  return g.closePath();
}

/** Whether (x, y) is within the grid drawn at layout. */
function within(layout: MapLayout, x: number, y: number): boolean {
  const size = mapSize(layout);

  return Math.abs(x - layout.x) <= size.width / 2 && Math.abs(y - layout.y) <= size.height / 2;
}
