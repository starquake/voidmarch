import type { BossBar } from './net/boss.ts';
import type { NoticeLog } from './net/noticelog.ts';
import type { DerelictDebug, EnemyDebug, EnemyGone, NetStatus, RemoteDebug } from './scenes/netplay.ts';
import type { ResolutionSetting } from './settings.ts';
import type { AutoSteps } from './sim/autoquality.ts';
import type { ControlMode } from './sim/input.ts';
import type { DamageState, Loadout } from './sim/loadout.ts';
import type { MusicPlace } from './sim/music.ts';
import type { StutterEvent } from './stutters.ts';

/** A rectangle on the canvas, in canvas pixels. */
export interface CanvasBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a HUD object is drawn: the HUD camera neither scrolls nor zooms, so its bounds are canvas pixels. */
export function canvasBox(o: { getBounds: () => CanvasBox }): CanvasBox {
  const { x, y, width, height } = o.getBounds();

  return { x, y, width, height };
}

/** Read-only state the E2E tests inspect through window.voidmarch. */
export interface DebugState {
  ready: boolean;
  scene: string;
  ship: { x: number; y: number; angle: number; thrusting: boolean };
  /** Where the main camera draws the ship, in canvas pixels (#444). */
  shipOnCanvas: { x: number; y: number };
  /** The build the bottom right shows, and where, and the text HUD's box, whose top line is the key hint, in canvas pixels (#442). */
  versionLabel: { text: string; box: CanvasBox } | undefined;
  hudText: CanvasBox;
  loadout: Loadout;
  damage: DamageState;
  /** Shield charges left, fractional while recharging, and whether the shield is drawn. */
  shield: number;
  shieldShown: boolean;
  rotationSnap: number;
  controlMode: ControlMode;
  effects: boolean;
  /** Whether WebGL draws in software, so effects start off unless the player picked them (#234). */
  softwareRenderer: boolean;
  /** Whether enemy bullets glow (#36); it follows the effects toggle. */
  enemyFireGlow: boolean;
  /**
   * The force field (#127): the ship's distance to the nearest closed side
   * (null with none), the zaps played, and the glow's dots drawn last frame (#262).
   */
  field: { distance: number | null; zaps: number; dots: number };
  projectiles: number;
  /** This player's own burst shards in flight (#72). */
  ownShards: number;
  /** Camera shakes so far, one per frame a boss falls near the ship (#355). */
  shakes: number;
  /** The parts this player owns, at their tiers, and the pickups on the ground (#77), with the owner of a part a ship dropped, '' for none (#413). */
  unlocks: Record<string, number>;
  pickups: { id: number; part: string; x: number; y: number; owner: string }[];
  /** The parts ships dropped, as drawn: whose, the owner's name under each, whether it pulses and blinks, and its seconds left; and how many marks the maps were last given (#413). */
  droppedParts: { id: number; owner: string; label: string; pulsing: boolean; blinking: boolean; secondsLeft: number }[];
  droppedOnMap: number;
  shotsFired: number;
  /** The fixed ticks the local sim has run: the game's own clock, for timing a rule (#383). */
  simTicks: number;
  zoom: number;
  /** The world area the main camera shows (#475). */
  view: { x: number; y: number; width: number; height: number };
  fps: number;
  /** The WebGL textures each stars layer's DynamicTexture holds: 1, or 0 on a canvas (#260). */
  layerTextures: number[];
  /** The average and worst frame time of the last second in ms, and the GPU's time for a recent frame where the browser can time it (#143). */
  frameMs: { average: number; worst: number };
  /** The game time the frames have been given so far, in ms, for timing the game against the frames (#483). */
  gameMs: number;
  gpuMs: number | undefined;
  /** The stutter recorder's events, oldest first (#481), and the last debug report copied, as JSON. */
  stutters: readonly StutterEvent[];
  debugReport: string | undefined;
  /** Whether the game loop caps the frame rate (V), and whether the player's low resolution draws at CSS pixels (#143). */
  fpsCap: boolean;
  cssPixels: boolean;
  /** The Resolution setting, whether Auto's lower resolution draws now, and the steps Auto took (#601). */
  resolution: ResolutionSetting;
  autoLow: boolean;
  autoSteps: AutoSteps;
  /**
   * The frame rate Auto judges, what the display shows by itself, the median
   * of the game's own work a frame in ms, whether 15 seconds of play are in,
   * and whether a lower resolution waits for a calm moment (#601).
   */
  autoQuality: { fps: number | undefined; displayFps: number; cpuMs: number | undefined; full: boolean; pending: boolean };
  /** Whether the zoom is a whole number (#475). */
  pixelPerfect: boolean;
  weaponFrame: number;
  /** Where the game is with the server; how far in the past others are drawn, and the delay it heads for, in ticks (#232); how many welcomes, one per connection. */
  net: { status: NetStatus; playerId: string | undefined; others: RemoteDebug[]; delayTicks: number; targetDelayTicks: number; welcomes: number };
  enemies: EnemyDebug[];
  /** The last enemies that left the page, and whether each exploded or went quietly, out of range (#231). */
  enemiesGone: EnemyGone[];
  /** Enemies this player shot down, and enemy bullets that hit this ship. */
  enemiesDestroyed: number;
  /** The id of the last enemy this player shot down. */
  lastEnemyDestroyed: number | undefined;
  hitsTaken: number;
  /** Rams the ship made or took. */
  rams: number;
  /** Whether the ship is down, its revive progress, and whether its player may respawn (#47). */
  downed: boolean;
  revive: number;
  canRespawn: boolean;
  /** The DOWN label under the ship and the respawn panel, as shown. */
  downLabel: string | undefined;
  /** The revive bar's fill under the ship while it's shown (#66). */
  reviveBar: number | undefined;
  /** Times a friend revived the ship. */
  revives: number;
  /** The down panel's text, with its gray line under it while that shows (#433). */
  downPanel: string | undefined;
  /** The respawns beside a squadmate this player has left (#433). */
  respawnCharges: number;
  /** The HUD's current notice, if any. */
  notice: string | undefined;
  /** Every notice said, even one replaced within a frame. */
  notices: NoticeLog;
  /** The HUD (#91): the panel's rows as "Label: value", the toasts showing, and the players with a card, by id (#526). */
  hud: { panel: string[]; toasts: string[]; cards: string[] };
  /** The player's squadron, "" before choosing, and whether the join screen is up. */
  squadron: string;
  squadronScreen: boolean;
  /** Whether the victory screen is open (#156). */
  victoryScreen: boolean;
  /** Whether the settings screen is open (#145). */
  settingsScreen: boolean;
  /** Whether the mouse is kept in the window (#408). */
  pointerLocked: boolean;
  /** Whether the page is fullscreen, or undefined where the browser can't switch (#408). */
  fullscreen: boolean | undefined;
  /** Where the drawn crosshair is while it is, in the game's pixels. */
  crosshair: { x: number; y: number } | undefined;
  /** Whether the intro screen is open (#193). */
  introScreen: boolean;
  /** The one-time hint showing, as its words (#410), and the hints shown on this page, by id. */
  hint: string | undefined;
  hintsShown: string[];
  /** The captain's box as shown (#417), the lines it showed on this page, and the syllables played. */
  captain: { who: string; text: string; letters: number; mood: string } | undefined;
  captainLines: string[];
  captainSyllables: number;
  /** The news shown at the top on this page, in order, each banner's lines joined (#606). */
  bannersShown: string[];
  /** The rows the season-so-far tables show on the join screen and above the down panel, 0 while hidden (#167). */
  standings: { join: number; down: number };
  /** Whether the touch controls are on (#180), and the buttons showing: touch's, or with a mouse the fullscreen switch (#408). */
  touch: boolean;
  touchButtons: string[];
  /** The touch sticks held, and whether the aim stick fires. */
  touchSticks: string[];
  touchFiring: boolean;
  /** Whether the full map is open (#100), and where its grid sits in device pixels. */
  mapOpen: boolean;
  mapLayout: { x: number; y: number; scale: number };
  /** How many rings around home are open, as the server says (#123); 0 for all, offline. */
  openRings: number;
  /** The sectors open on their own, like the Dreadnought's (#124). */
  openedSectors: string[];
  /** The derelicts waiting to be rescued, and how many this player rescued (#52). */
  derelicts: DerelictDebug[];
  rescues: number;
  /** Derelicts this client saw start teleporting away, and those still teleporting (#190). */
  teleports: number;
  departing: number;
  /** The last sector cleared and the part it gave this player (#101). */
  lastClear: { sector: string; reward: string | undefined } | undefined;
  /** The cleared sectors, as the server says (#99), sorted; none offline. */
  clearedSectors: string[];
  /** The world event running, as the HUD's line says it (#102). */
  worldEvent: string | undefined;
  /** The player's squadron's mission (#101), and its banner while it shows. */
  mission: string | undefined;
  missionBanner: string | undefined;
  /** The announcement banner's font family (#254). */
  missionBannerFont: string;
  /** The tip of the mission's edge arrow while it is drawn, in CSS pixels (#549); the full map hides it by alpha. */
  missionArrowTip: { x: number; y: number } | undefined;
  /** The labels of the edge arrows drawn now (#606), and what each arrow and its label cover, in canvas pixels. */
  edgeArrows: string[];
  edgeArrowBoxes: { text: string; box: CanvasBox }[];
  /** What the edge arrows keep clear of, in canvas pixels: the buttons, the page's HUD, the minimap and the text at the bottom right (#606, after the test of #611). */
  hudBoxes: CanvasBox[];
  /** The HUD's sector line: "Sector B3 · hostile" (#99). */
  sector: string;
  /** The boss health bar at the top, while it's shown (#89). */
  boss: BossBar | undefined;
  audio: {
    /** The Sound and Music volumes in percent, 0 for off (#437). */
    sound: number;
    music: number;
    locked: boolean;
    /** Which Phaser sound backend runs: webaudio, html5, or none. */
    backend: string;
    /** Where the music thinks the ship is (#187). */
    musicPlace: MusicPlace;
    playingMusic: string | null;
    /** The playing track's volume, rising as it fades in (#187); 0 with none. */
    musicVolume: number;
    /** The engine loop's volume, which the Sound setting scales and the Music setting doesn't (#437). */
    engineVolume: number;
    /** One-shot sounds played so far, and the volume of the ship's own last shot, both following the Sound setting (#437). */
    effectsPlayed: number;
    lastShotVolume: number;
    /** Tracks still fading out. */
    fadingMusic: number;
  };
}

declare global {
  interface Window {
    voidmarch?: DebugState;
  }
}

/**
 * Publishes state for the E2E tests and debugging as target's `voidmarch`
 * (#264). Nothing is built until the first read; from then on the returned
 * refresh rebuilds it, called at the end of every frame, so later reads see
 * whole frames.
 */
export function publishDebugState(build: () => DebugState, target: { voidmarch?: DebugState } = window): () => void {
  let state: DebugState | undefined;
  Object.defineProperty(target, 'voidmarch', { get: () => (state ??= build()), configurable: true, enumerable: true });

  return () => {
    if (state !== undefined) {
      state = build();
    }
  };
}
