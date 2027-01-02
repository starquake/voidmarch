import Phaser from 'phaser';

import { BackgroundTicker, workerTimer } from '../background.ts';
import { canvasBox, publishDebugState, type DebugState } from '../debug.ts';
import { FrameTimes, GpuTimer } from '../frametimes.ts';
import { wireFormatFrom } from '../net/codec.ts';
import type { SocketLike } from '../net/connection.ts';
import { gameSocketUrl } from '../net/early.ts';
import { CROSSHAIR_CELLS, edgeCells } from '../crosshair.ts';
import { drawnResolution, renderSize, type DrawnResolution, type RenderSize } from '../display.ts';
import {
  forgetAutoStep,
  loadAudioSettings,
  loadAutoSteps,
  saveAutoStep,
  loadControlMode,
  loadDisplaySettings,
  loadHints,
  loadToken,
  loadViewSettings,
  saveAudioSettings,
  saveControlMode,
  saveDisplaySettings,
  loadTaunts,
  saveHints,
  saveTaunts,
  saveViewSettings,
  setTokenAside,
  type AudioSettings,
  type DisplaySettings,
} from '../settings.ts';
import { LAYER_FPS, LAYER_FRAMES, keys, pickupFile, weaponTiming } from '../sprites.ts';
import type { LayerLayout } from '../layers.ts';
import { drawLayer } from './starlayer.ts';
import { moveCrosshair, rescalePoint, type InputSnapshot, type ScreenPoint } from '../sim/input.ts';
import { changeOption, optionRows, slideOption, stepOption, type OptionId, type Options } from '../sim/options.ts';
import { SettingsScreen, type RowChange } from '../settingsscreen.ts';
import { ElsewhereScreen } from '../elsewherescreen.ts';
import type { IntroScreen } from '../introscreen.ts';
import { HudView, type GaugeSlot, type PartView, type SlotKind } from '../hud.ts';
import { CaptainBox } from '../captainbox.ts';
import type { CaptainSpoke } from '../gen/voidmarch/v1/messages_pb.js';
import { HintView } from '../hints.ts';
import { Hints, anyOnScreen, calloutFor, calloutKind, choosesParts, newPartCallout, type HintId } from '../sim/hints.ts';
import { WorldEventKind } from '../gen/voidmarch/v1/messages_pb.js';
import { babble } from '../sim/babble.ts';
import { captainLine } from '../sim/captains.ts';
import { CaptainTalk, type Talking } from '../sim/captaintalk.ts';
import { NO_HINT_MEMO, gunMoment, hintMoments, type HintMemo } from '../sim/hintmoments.ts';
import { REVIVE_RADIUS } from '../sim/rules.gen.ts';
import { AnnouncementView } from '../announcement.ts';
import { connectionToast, downPanelHint, downPanelText, hullPips, panelRows, rejoinPips, shieldPips } from '../sim/hud.ts';
import { ENGINES, SHIELD_STATS, SHIELDS, WEAPONS, damageState, type Loadout } from '../sim/loadout.ts';
import { PART_HINTS, defaultUnlocks, nextPart, ownedParts, partLabel, tierCss, withTiers, type PartId } from '../sim/parts.ts';
import { PartListTimer } from '../sim/partkeys.ts';
import { VictoryScreen } from '../victory.ts';
import { StandingsPanel } from '../standings.ts';
import { MapView, polygon } from './mapview.ts';
import { isWeapon, sandbox, type FrameEvents } from '../simwasm.ts';
import {
  BOSS_FALL_SHAKE_INTENSITY,
  BOSS_FALL_SHAKE_MS,
  HOME_SPAWN_Y,
  RESPAWN_DELAY,
  RESPAWN_SPACING,
  ROTATION_SNAP_STEPS,
  EVENT_COLOR,
  HELP_COLOR,
  DIM_CSS,
  MISSION_ARROW_MARGIN_PX,
  EDGE_ARROW_HUD_GAP_PX,
  EDGE_ARROW_STEP_PX,
  MISSION_ARROW_SIZE_PX,
  MISSION_LABEL_OFFSET,
  MISSION_BANNER_MS,
  NEW_VERSION_NOTICE_MS,
  MISSION_COLOR,
  SECTOR_LINE_ALPHA,
  SECTOR_LINE_COLOR,
  SECTOR_VIEW_MARGIN,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  WEAPON_STATS,
  CLOSED_SHADE_ALPHA,
  FIELD_GLOW_ALPHA,
  FIELD_SPARK_COLOR,
  FIELD_SPARK_JUMP,
  FIELD_STRAND_ALPHA,
  FIELD_ZAP_EVERY_MS,
  RING_TINT_FADE_MS,
  MINIMAP_REDRAW_MS,
  CROSSHAIR_COLOR,
  CROSSHAIR_DEPTH,
  EDGE_ARROW_DEPTH,
  CROSSHAIR_EDGE_ALPHA,
  FPS_CAP,
  AUTO_RESIZE_PAUSE_MS,
  AUTO_TARGET_FPS,
  TOUCH_AIM_REACH,
  UI_FONT,
  DEV_SHORT_ATTACK_SECONDS,
  NOTICE_MS,
  VERSION_LABEL_CSS,
  VERSION_LABEL_GAP_PX,
} from '../sim/tuning.ts';
import { fieldColor, fieldSides, nearestSide, sparks, zapVolume, type Side } from '../sim/forcefield.ts';
import { TouchControls, buttonAt, mouseButtons, touchButtons, touchLayout, touchMode, touchUnit, type ButtonRect, type Point } from '../sim/touch.ts';
import {
  ALL_OPEN,
  arrowEdge,
  arrowFootprint,
  clearOfHud,
  fadeColor,
  closedEdges,
  goldArrowSector,
  missionArrow,
  missionArrowLabel,
  missionNewsWaits,
  ringTint,
  sectorCorners,
  sectorLine,
  sectorName,
  sectorState,
  sectorOpen,
  sectorsInView,
  type Insets,
  type ScreenBox,
} from '../sim/sectors.ts';
import { musicPlace } from '../sim/music.ts';
import { asteroidField } from '../sim/world.ts';
import { autoLowZoom, crosshairCell, textResolution } from '../sim/zoom.ts';
import { AutoQuality, autoCandidates, autoNotice, calmMoment, frameCounts, restartsAuto, type AutoReason, type AutoStep, type AutoSteps, type DisplayRate } from '../sim/autoquality.ts';
import { SquadronScreen } from '../squadrons.ts';
import { WeaponAnimator } from '../weaponframes.ts';
import { bossBar } from '../net/boss.ts';
import { delayLine } from '../net/timeline.ts';
import { eventArrow } from '../net/events.ts';
import { NEW_VERSION_BANNER, VersionCheck } from '../net/version.ts';
import { ShipAudio } from './audio.ts';
import { BossBarView } from './bossbar.ts';
import { FieldGlow } from './fieldglow.ts';
import { NetPlay, type NetFrame } from './netplay.ts';
import { PickupsView } from './pickups.ts';
import { Resample, registerResample } from './resample.ts';
import { vignetteImage } from '../vignette.ts';
import { SPRITE_FACING, ShipView } from './shipview.ts';
import { TouchView } from './touchview.ts';
import { registerSmallBlend } from './blend.ts';
import { allBlack, blankSamples } from '../display.ts';
import { loadBloomBroken, saveBloomBroken } from '../settings.ts';
import { fullscreenState, switchFullscreen } from '../fullscreen.ts';
import { fromEnemyKind } from '../net/mapping.ts';
import { Diagnostics } from '../diag.ts';
import { isSoftwareRenderer, rendererName } from '../renderer.ts';
import { finishDrawing, warmUp } from './warmup.ts';
import { copyText, formatReport, REPORT_COPIED, REPORT_NOT_COPIED, StutterRecorder, type ReportContext } from '../stutters.ts';
import { MAX_EXTRAPOLATION_TICKS } from '../net/interpolation.ts';
import { hookStutters } from './stutterhooks.ts';

/** How far each background layer moves relative to the camera. */
const PARALLAX = [0.05, 0.15, 0.3] as const;
const CAMERA_LERP = 0.15;
/** The renderer's name in the report and Auto's memory when the game draws without WebGL. */
const CANVAS_RENDERER = 'canvas';
/** A 0xrrggbb color as CSS. */
const cssColor = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const CROSSHAIR_EDGE = edgeCells(CROSSHAIR_CELLS);
/** The page's HUD that the edge arrows keep clear of: the panel, the squadmates' cards, and the part slots with the bars (#606, after the test of #611). */
const PAGE_HUD = ['#hud-panel', '#hud-cards', '#hud-gauge', '#captain'] as const;
/** Bloom's blur reach, in screen pixels at EFFECT_ZOOM. */
const BLOOM_BLUR = 3;
/** What counts as bright enough to bloom, how many blur rounds, and how much of the bloom adds to the scene. */
const BLOOM_THRESHOLD = 0.55;
const BLOOM_BLUR_STEPS = 4;
const BLOOM_AMOUNT = 0.6;
/** The vignette: centered, reaching 0.9 of the screen, at strength 0.35, as the filter it replaces (#143). */
const VIGNETTE = { x: 0.5, y: 0.5, radius: 0.9, strength: 0.35 };
const VIGNETTE_KEY = 'vignette';
/** The vignette image's size; stretched with smoothing, its gradient needs no more. */
const VIGNETTE_SIZE = 256;
/**
 * Filters work in screen pixels, so their reach is scaled by zoom / EFFECT_ZOOM
 * to look the same on every screen size and display scaling. 2 is the zoom of
 * a 1280x720 window, where the effects were tuned.
 */
const EFFECT_ZOOM = 2;
/** The scale the baked glowing enemy bullets are drawn at, having been baked at twice the art's size. */
const BAKED_GLOW_SCALE = 0.5;
/** Bloom's threshold and blur run at this share of the screen's size (#143). */
const BLOOM_SCALE = 0.5;
const HUD_REFRESH_MS = 250;
/** Particles in a hit's spark. */
const HIT_SPARKS = 5;
/** HUD text size and margin in CSS pixels; scaled to device pixels on resize. */
/** A burst's shards are the auto cannon's shot in this gold (#72). */
const SHARD_TINT = 0xffd27a;
const HUD_FONT_PX = 12;
const HUD_MARGIN_PX = 8;
/** The "You're down" panel (#47): its text size, padding and height on screen, in CSS pixels and a fraction of the height. */
const DOWN_PANEL_FONT_PX = 14;
const DOWN_PANEL_PADDING_X = 12;
const DOWN_PANEL_PADDING_Y = 8;
const DOWN_PANEL_Y = 0.8;
/** How many frames in the bloom is checked for drawing the world black, once things have settled (#180). */
const BLOOM_CHECK_FRAME = 30;
/** Bottom right: the keys to the intro screen, which lists the rest (#193), and the settings. */
const KEY_HINT = 'F1 help · F2 settings';
/** The gauge slot each part key switches, and whose list it shows (#191, #259). */
const PART_KEY_SLOTS: ReadonlyMap<string, SlotKind> = new Map([
  ['Digit1', 'weapon'],
  ['Digit2', 'engine'],
  ['Digit3', 'shield'],
]);

interface Background {
  sprite: Phaser.GameObjects.TileSprite;
  factor: number;
  /** A stars layer's pieces (#222), drawn into the texture the sprite tiles; without, the sprite steps its sheet's frames. */
  pieces: { sheet: string; layout: LayerLayout; texture: Phaser.Textures.DynamicTexture } | undefined;
}

/** What the game scene shares with the front door (#227). */
export interface SandboxOptions {
  /** The intro screen, which the front door opens on a first visit. */
  intro: IntroScreen;
  /** Runs once the scene is up. */
  ready: () => void;
  /** The socket the page opened while the game got ready, if any (#560). */
  early: () => SocketLike | undefined;
  /** The build the bottom right names, read from /version while the game loaded; undefined for none (#442). */
  versionLabel: string | undefined;
  /** What the display shows by itself, measured since the page opened (#601). */
  displayRate: DisplayRate;
}

/** The single-player sandbox: fly, aim and shoot around the home planet. */
export class SandboxScene extends Phaser.Scene {
  private readonly sim = sandbox();
  private world!: Phaser.GameObjects.Layer;
  private backgrounds: Background[] = [];
  private backgroundFrame = 0;
  /** The background's tint now, fading toward the ring the ship is in (#136). */
  private backgroundTint = 0xffffff;
  private ships!: Phaser.GameObjects.Container;
  private pickups!: PickupsView;
  /** The HUD's page elements (#91): the gauge, the panel and the toasts. */
  private readonly hudView = new HudView((kind, part) => {
    this.fitPart(kind, part);
  });
  /** Whether the text HUD shows frames per second: F3 on a development server (#91, decision 2). */
  private showFps = false;
  /** The own ship's loadout as last drawn, so any change redraws it. */
  private shownLoadout = '';
  private ship!: ShipView;
  private net: NetPlay | undefined;
  private readonly victoryScreen = new VictoryScreen();
  private readonly settingsScreen = new SettingsScreen(
    (row, how) => {
      this.setOption(row.id, how);
    },
    () => this.copyReport(),
  );
  private readonly squadronScreen = new SquadronScreen();
  /** Shown while another tab of the same player plays (#353). */
  private readonly elsewhereScreen = new ElsewhereScreen();
  /** The intro screen (#193), from the first visit's front door (#227) and from F1. */
  private readonly introScreen: IntroScreen;
  /** Tells the front door the game is up. */
  private readonly ready: () => void;
  private readonly early: () => SocketLike | undefined;
  /** The season so far on the join screen, and above the down panel while down or while Tab is held (#167). */
  private readonly standingsJoin = new StandingsPanel('#standings-join');
  private readonly standingsDown = new StandingsPanel('#standings-down');
  private standingsHeld = false;
  /** A phone held upright, where the page shows only the rotate notice. */
  private readonly portrait = window.matchMedia('(orientation: portrait)');
  /** Twin-stick touch controls on a tablet (#180). */
  private readonly touchOn = touchMode((query) => window.matchMedia(query).matches, window.location.search);
  private readonly touch = new TouchControls();
  private touchView: TouchView | undefined;
  private touchButtonRects: ButtonRect[] = [];
  /** Where the mission arrow's tip was last drawn, in canvas pixels. */
  private missionArrowTip: { x: number; y: number } | undefined;
  /** Whether the left button went down on the fullscreen switch, which neither fires nor keeps the mouse (#408). */
  private switchPressed = false;
  /** The safe area's insets in canvas pixels, read on resize (#180, #442, #549). */
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** The page's HUD boxes the edge arrows keep clear of, in canvas pixels, read when they change size, when a part shows or hides, and on resize. */
  private pageHudBoxes: ScreenBox[] = [];
  /** What each edge arrow's label and arrow cover now, in canvas pixels. */
  private readonly edgeArrowBoxes = new Map<Phaser.GameObjects.Text, ScreenBox>();
  private maps!: MapView;
  /** The sector edges near the view (#99) and the closed ones' shade (#123), with the frontier and the sectors they were drawn for (#265). */
  private sectorLines!: Phaser.GameObjects.Graphics;
  private closedLayer!: Phaser.GameObjects.Graphics;
  private closedDrawn = -1;
  private sectorsDrawn = '';
  /** The force field on the closed sectors' edge (#127): its sides, its layer, drawn every frame, and its zaps. */
  private closedSides: Side[] = [];
  private fieldLayer!: Phaser.GameObjects.Graphics;
  private fieldGlow!: FieldGlow;
  private lastZap = Number.NEGATIVE_INFINITY;
  private fieldZaps = 0;
  private projectileSprites: Phaser.GameObjects.Sprite[] = [];
  /** Enemy bullets fly on their own layer, above the players' shots, so enemy fire stands out (#36). */
  private enemyFire!: Phaser.GameObjects.Layer;
  private muzzleFlash!: Phaser.GameObjects.Particles.ParticleEmitter;
  private puff!: Phaser.GameObjects.Particles.ParticleEmitter;
  private bloom: Phaser.Filters.ParallelFilters | undefined;
  private bloomBlur: Phaser.Filters.Blur | undefined;
  /** Set where the bloom draws the world black, so it stays off (#180). */
  private bloomBroken = false;
  /** The vignette as an overlay on the HUD camera, over the bloomed world (#143). */
  private vignette!: Phaser.GameObjects.Image;
  private hudCamera!: Phaser.Cameras.Scene2D.Camera;
  private hud!: Phaser.GameObjects.Text;
  private readonly versionText: string | undefined;
  private versionLabel: Phaser.GameObjects.Text | undefined;
  /** The key hint alone, never drawn: the HUD's lines are right-aligned, so the hint's own width places the build beside it. */
  private keyHintMeasure: Phaser.GameObjects.Text | undefined;
  private bossBar!: BossBarView;
  private missionArrow!: Phaser.GameObjects.Graphics;
  /** The crosshair drawn while the mouse is kept in the window (#408). */
  private crosshairView!: Phaser.GameObjects.Graphics;
  /** Where the crosshair is on the screen while the mouse is locked, else undefined. */
  private crosshair: ScreenPoint | undefined;
  /** Where the cursor was when the lock was asked for: the crosshair starts there. */
  private lockStart: ScreenPoint | undefined;
  private missionLabel!: Phaser.GameObjects.Text;
  private attackLabel!: Phaser.GameObjects.Text;
  private helpLabel!: Phaser.GameObjects.Text;
  /** The announcement banner, a page element over everything (#272, decision 3). */
  private readonly announcement = new AnnouncementView();
  private announcedMission: string | undefined;
  /** Whether this page told of a mission yet. */
  private missionTold = false;
  /** The new version's announcement shows until the page reloads (#462). */
  private newVersion = false;
  /** When the announcement showing ends, or undefined while none shows. */
  private announcementUntil: number | undefined;
  private downPanel!: Phaser.GameObjects.Text;
  /** The gray line under the down panel: J without a respawn charge (#433). */
  private downPanelHint!: Phaser.GameObjects.Text;
  /** Whether the ship was down last frame and was respawned since, to count revives. */
  private wasDown = false;
  private respawned = false;
  private revives = 0;
  private moveKeys!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private effects = true;
  /** The effects the player picked in the settings, or undefined to leave them to the renderer (#234). */
  private effectsPicked: boolean | undefined;
  /** Whether `?effects=0` turned the effects off for this visit, until the player changes the Effects row. */
  private effectsOffAsked = false;
  /** Whether WebGL draws in software, where effects start off (#234). */
  private softwareRenderer = false;
  /** The graphics card, as WebGL names it, or `canvas` without WebGL: Auto's steps hold for one card (#601, decision 11). */
  private rendererLabel = CANVAS_RENDERER;
  /** The steps Auto took in this browser (#601). */
  private autoSteps: AutoSteps = { resolution: false, effects: false };
  /** The resolution the canvas draws at, for the window fit in main.ts; undefined until the scene is made. */
  drawn: DrawnResolution | undefined;
  /** Judges whether the game is slow, to turn things on Auto down (#601). */
  private readonly autoQuality = new AutoQuality();
  private readonly displayRate: DisplayRate;
  /** When Phaser's step started, and the game's own work in the last frame, in ms (#601, decision 8). */
  private stepStartedAt = 0;
  private cpuMs = 0;
  /** `?slow=30`: on a development server, the game counts as running at that rate, on a graphics card (#601). */
  private askedSlowFps: number | undefined;
  private pretendingSlow = false;
  /** WebGL's limits and the page's errors in the HUD, with `?diag=1` (#180). */
  private diagnostics: Diagnostics | undefined;
  private shotsFired = 0;
  private hudUpdatedAt = 0;
  private debug!: DebugState;
  /** Brings window.voidmarch up to date at the end of a frame, once something has read it (#264). */
  private refreshDebug!: () => void;
  private readonly frameTimes = new FrameTimes();
  /** The game time the frames have been given so far, in ms. */
  private gameMs = 0;
  /** Long frames and late snapshots, for F9's debug report (#481). */
  private readonly stutters = new StutterRecorder(MAX_EXTRAPOLATION_TICKS);
  private lastFrameAt = 0;
  /** The screen open when the recorder last heard, so it hears of each change. */
  private markedScreen = '';
  /** The toast after copying the debug report, and when it goes. */
  private reportToast: { text: string; until: number } | undefined;
  private mapsDrawnAt = -Infinity;
  private displaySettings!: DisplaySettings;
  private gpuTimer: GpuTimer | undefined;
  private weaponFrames = new WeaponAnimator(weaponTiming('autoCannon'));
  private audioSettings!: AudioSettings;
  private audio!: ShipAudio;
  /** Closes the drop-up a tap of 1, 2 or 3 showed (#259). */
  private readonly partList = new PartListTimer<SlotKind>();
  /** The one-time hints (#410): which one shows, and their boxes on the page. */
  private readonly hints = new Hints(loadHints(), (saved) => {
    saveHints(saved);
  });
  private hintView!: HintView;
  /** The boss captains' lines (#417): which one shows, its box on the page, and whether the player wants them. */
  private readonly captainTalk = new CaptainTalk();
  private captainBox!: CaptainBox;
  private captainShown: Talking | undefined;
  private captainSyllables = 0;
  private taunts = loadTaunts();
  /** The slot the callout showing points at. */
  private calloutSlot: SlotKind | undefined;
  /** Time played online, for the map's hint, and what the hints' moments remember from the last frame (#606). */
  private playMs = 0;
  private hintMemo: HintMemo = NO_HINT_MEMO;
  /** The hints whose first step is done, which then have other words (#606, decision 34). */
  private hintSecondSteps: readonly HintId[] = [];
  /** The shots fired as the hints last looked, for the gun's hint. */
  private hintShots = 0;
  /** Whether the fire button is held, and the force field zaps the ship, this frame. */
  private fireHeld = false;
  private zapping = false;
  /** The news shown on this page, for the E2E tests. */
  private readonly bannersShown: string[] = [];

  constructor(options: SandboxOptions) {
    super('sandbox');
    this.introScreen = options.intro;
    this.ready = options.ready;
    this.early = options.early;
    this.versionText = options.versionLabel;
    this.displayRate = options.displayRate;
    this.introScreen.onClose(() => {
      // On a first visit the join screen waited behind it; Enter joins again.
      if (this.squadronScreen.open) {
        this.squadronScreen.focusPick();
      }
    });
  }

  create(): void {
    this.sim.controlMode = loadControlMode();
    this.audioSettings = loadAudioSettings();
    this.displaySettings = loadDisplaySettings();
    this.audio = new ShipAudio(this, this.audioSettings, (what) => {
      this.stutters.mark(what);
    });
    this.world = this.add.layer();
    this.createBackgrounds();
    this.createScenery();
    const pickupLayer = this.add.layer();
    this.world.add(pickupLayer);
    this.pickups = new PickupsView(this, pickupLayer);
    this.ships = this.add.container(0, 0);
    this.world.add(this.ships);
    this.ship = new ShipView(this, this.ships, this.sim.ship.x, this.sim.ship.y);
    this.createProjectiles();
    this.createParticles();
    this.createCameras();
    this.timeGpu();
    this.checkBloom();
    this.createInput();
    if (this.touchOn) {
      this.createTouch();
    } else {
      this.touchView = new TouchView(this, (object) => {
        this.cameras.main.ignore(object);
      });
    }
    const asked = new URLSearchParams(window.location.search);
    const view = loadViewSettings();
    if (view.snapRotation) {
      this.sim.setRotationSnap(ROTATION_SNAP_STEPS);
    }
    const renderer = this.renderer;
    this.rendererLabel = renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? rendererName(renderer.gl) : CANVAS_RENDERER;
    this.softwareRenderer = renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer && isSoftwareRenderer(this.rendererLabel);
    this.effectsPicked = view.effects;
    const slow = Number(asked.get('slow'));
    this.askedSlowFps = slow > 0 ? slow : undefined;
    this.game.events.on(Phaser.Core.Events.PRE_STEP, () => {
      this.stepStartedAt = performance.now();
    });
    this.game.events.on(Phaser.Core.Events.POST_RENDER, () => {
      this.cpuMs = performance.now() - this.stepStartedAt;
    });
    // main.ts sized the canvas before the graphics card was known, so a step taken on another card is undone here.
    const sizedFor = drawnResolution(this.displaySettings.resolution, loadAutoSteps(Date.now(), undefined));
    this.autoSteps = loadAutoSteps(Date.now(), this.rendererLabel);
    this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
    if (this.drawn !== sizedFor) {
      window.dispatchEvent(new Event('resize'));
    }
    // ?effects=0 is for this visit only, so it isn't saved.
    this.effectsOffAsked = asked.get('effects') === '0';
    if (!this.effectsShown()) {
      this.setEffects(false);
    }
    if (asked.get('diag') === '1') {
      this.diagnostics = new Diagnostics(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? renderer.gl : undefined, this.game.canvas);
    }
    this.applyLoadout();
    this.hintView = new HintView(this.touchOn, this.displaySettings.pointerLock, (kind) => {
      this.hudView.show(kind);
    });
    this.captainBox = new CaptainBox();
    this.resize();
    this.scale.on(Phaser.Scale.Events.RESIZE, (_game: unknown, _base: unknown, _display: unknown, previousWidth: number, previousHeight: number) => {
      this.keepCrosshairInPlace(previousWidth, previousHeight);
      this.resize();
    });
    this.startNetPlay();

    this.debug = {
      ready: true,
      scene: this.scene.key,
      ship: { x: 0, y: 0, angle: 0, thrusting: false },
      shipOnCanvas: { x: 0, y: 0 },
      versionLabel: undefined,
      hudText: { x: 0, y: 0, width: 0, height: 0 },
      loadout: this.sim.ship.loadout,
      damage: 'fullHealth',
      shield: 0,
      shieldShown: false,
      rotationSnap: 0,
      controlMode: this.sim.controlMode,
      effects: this.effects,
      softwareRenderer: this.softwareRenderer,
      projectiles: 0,
      ownShards: 0,
      shakes: 0,
      unlocks: {},
      pickups: [],
      droppedParts: [],
      droppedOnMap: 0,
      shotsFired: 0,
      simTicks: 0,
      zoom: 1,
      view: { x: 0, y: 0, width: 0, height: 0 },
      fps: 0,
      layerTextures: (this.registry.get('layerTextures') as number[] | undefined) ?? [],
      frameMs: { average: 0, worst: 0 },
      gameMs: 0,
      stutters: [],
      debugReport: undefined,
      fpsCap: false,
      cssPixels: false,
      resolution: 'auto',
      autoLow: false,
      autoSteps: { resolution: false, effects: false },
      autoQuality: { fps: undefined, displayFps: 0, cpuMs: undefined, full: false, pending: false },
      pixelPerfect: true,
      gpuMs: undefined,
      weaponFrame: 0,
      audio: {
        sound: 0,
        music: 0,
        locked: true,
        backend: 'none',
        musicPlace: 'home',
        playingMusic: null,
        musicVolume: 0,
        engineVolume: 0,
        effectsPlayed: 0,
        lastShotVolume: 0,
        fadingMusic: 0,
      },
      net: { status: 'offline', playerId: undefined, others: [], delayTicks: 0, targetDelayTicks: 0, welcomes: 0 },
      enemies: [],
      enemiesGone: [],
      enemiesDestroyed: 0,
      lastEnemyDestroyed: undefined,
      enemyFireGlow: false,
      field: { distance: null, zaps: 0, dots: 0 },
      hitsTaken: 0,
      rams: 0,
      downed: false,
      revive: 0,
      canRespawn: false,
      downLabel: undefined,
      reviveBar: undefined,
      revives: 0,
      downPanel: undefined,
      respawnCharges: 0,
      notice: undefined,
      notices: { said: 0, recent: [] },
      hud: { panel: [], toasts: [], cards: [] },
      squadron: '',
      squadronScreen: false,
      victoryScreen: false,
      settingsScreen: false,
      pointerLocked: false,
      fullscreen: undefined,
      crosshair: undefined,
      introScreen: false,
      hint: undefined,
      hintsShown: [],
      captain: undefined,
      captainLines: [],
      captainSyllables: 0,
      bannersShown: [],
      standings: { join: 0, down: 0 },
      touch: this.touchOn,
      touchButtons: [],
      touchSticks: [],
      touchFiring: false,
      mapOpen: false,
      openRings: 0,
      openedSectors: [],
      mapLayout: { x: 0, y: 0, scale: 0 },
      boss: undefined,
      sector: '',
      mission: undefined,
      missionArrowTip: undefined,
      edgeArrows: [],
      edgeArrowBoxes: [],
      hudBoxes: [],
      worldEvent: undefined,
      lastClear: undefined,
      clearedSectors: [],
      missionBanner: undefined,
      missionBannerFont: '',
      derelicts: [],
      rescues: 0,
      teleports: 0,
      departing: 0,
    };
    this.refreshDebug = publishDebugState(() => this.debugState());
    hookStutters(this, this.stutters);
    warmUp(this);
    this.readyAfterFirstFrame();
  }

  /**
   * Ends the loading strip, and says hello to the server (#560), once the
   * GPU has drawn the first frame (#471): it builds the shaders of all that
   * is on screen from the start, so play doesn't. The bloom draws in it even
   * with Effects off, so turning them on builds nothing.
   */
  private readyAfterFirstFrame(): void {
    if (this.bloom !== undefined) {
      this.bloom.active = !this.bloomBroken;
    }
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      finishDrawing(this.renderer);
      this.setEffects(this.effects);
      this.ready();
      this.net?.start();
      this.stutters.start(performance.now());
      this.autoQuality.start();
    });
  }

  override update(time: number, deltaMs: number): void {
    this.frameTimes.add(deltaMs, time);
    this.gameMs += deltaMs;
    this.markFrame();
    if (this.pointerLocked && !this.lockWanted) {
      document.exitPointerLock();
    }
    this.drawCrosshair();
    const input = this.readInput();
    this.fireHeld = input.fire;
    const events = this.sim.advance(deltaMs / 1000, input, this.net?.squadmateDistance, this.net?.friendDistance);
    this.burstExpired(events);
    const net = this.net?.update(events);
    if (loadoutKey(this.sim.ship.loadout) !== this.shownLoadout) {
      this.applyLoadout();
    }
    this.openVictoryIfDue();
    this.updateStandings();
    this.drawTouch();
    this.diagnostics?.check();
    this.drawShip(events);
    this.countRevive();
    this.updateDownPanel();
    if (net !== undefined) {
      this.showHits(net);
    }
    this.drawProjectiles();
    this.updatePartList();
    this.playEffects(events);
    this.audio.update(this.sim.ship, events);
    this.scrollBackgrounds(time, deltaMs);
    this.bossBar.show(bossBar(this.net?.bosses ?? [], this.sim.ship.x, this.sim.ship.y));
    this.audio.setMusicPlace(musicPlace(sectorName(this.sim.ship.x, this.sim.ship.y), this.victoryScreen.open));
    this.drawMissionArrow();
    this.drawMaps();
    this.drawSectors();
    this.drawField(time);
    if (this.net?.status === 'online' && !this.screenOpen && !this.squadronScreen.open) {
      this.net.play(deltaMs);
    }
    this.announceMission(time);
    this.updateCaptain();
    this.updateHints(deltaMs);
    // Every frame, so a screen opening never has the HUD over it.
    this.hudView.cover(this.maps.open, this.screenOpen || this.squadronScreen.open || this.sim.downed);
    this.drawCaptain();
    if (time - this.hudUpdatedAt > HUD_REFRESH_MS) {
      this.hudUpdatedAt = time;
      this.updateHud();
    }
    const captainMoved = this.captainBox.takeShown();
    if (this.hudView.takeShown() || captainMoved) {
      // Read now, one layout on this frame only: the ResizeObserver's read comes after this frame is drawn.
      this.readPageHud();
      this.drawMissionArrow();
    }
    this.refreshDebug();
  }

  /**
   * Announces in the middle of the screen, one after another: a finished
   * mission, then the squadron's new one whenever it starts or changes (#101).
   */
  private announceMission(time: number): void {
    const net = this.net;
    if (net === undefined || this.newVersion) {
      return;
    }
    const mission = net.mission;
    if (!missionNewsWaits(this.missionTold, this.introScreen.open)) {
      if (mission !== undefined && mission !== this.announcedMission) {
        net.banners.push(net.missionNews(mission));
        this.missionTold = true;
      }
      this.announcedMission = mission;
    }
    if (this.announcementUntil !== undefined && time <= this.announcementUntil) {
      return;
    }
    const next = net.banners.shift();
    if (next !== undefined) {
      this.announcement.show(next);
      this.bannersShown.push(next.join('\n'));
      this.announcementUntil = time + MISSION_BANNER_MS;
    } else if (this.announcementUntil !== undefined) {
      this.announcement.hide();
      this.announcementUntil = undefined;
    }
  }

  /** A captain talked (#417): the line waits for its turn, unless the player turned them off or this client doesn't know it. */
  private captainSpoke(spoke: CaptainSpoke): void {
    const line = this.taunts ? captainLine(spoke, fromEnemyKind(spoke.kind)) : undefined;
    if (line !== undefined) {
      this.captainTalk.say(line, babble(line.text, line.fleet, line.pitch, Math.random), performance.now(), this.captainDistance(spoke.captain));
    }
  }

  /** How far the boss of captain is from the ship. */
  private captainDistance(captain: number): number {
    const boss = this.net?.bosses.find((b) => b.captain === captain);

    return boss === undefined ? Infinity : Math.hypot(boss.x - this.sim.ship.x, boss.y - this.sim.ship.y);
  }

  /** Steps the captain's line and plays its babble (#417): it starts after the news and the hints, and never under a screen or a part list. */
  private updateCaptain(): void {
    const news = this.announcementUntil !== undefined || (this.net?.banners.length ?? 0) > 0 || this.newVersion || this.hintView.text !== undefined;
    const { shown, stopped, sounds } = this.captainTalk.step(performance.now(), { covered: this.captainCovered, news });
    this.captainShown = shown;
    if (stopped !== undefined) {
      this.audio.stopCaptain(stopped);
    }
    for (const sound of sounds) {
      if (shown !== undefined && this.audio.captainSyllable(shown.line.fleet, sound)) {
        this.captainSyllables++;
      }
    }
  }

  private get captainCovered(): boolean {
    return this.screenOpen || this.squadronScreen.open || this.hudView.dropOpen !== undefined || (this.touchOn && this.portrait.matches);
  }

  /** Draws the captain's box (#417), after the gauge beside it showed or hid. */
  private drawCaptain(): void {
    // The down panel is drawn on the canvas, in its pixels.
    const downPanel = this.sim.downed ? canvasBox(this.downPanel).x / this.cssRatio() : undefined;
    this.captainBox.show(this.captainShown, this.captainCovered, downPanel);
  }

  /**
   * The one-time hints (#410): their moments, what the player did, and the
   * hint to show, never before the squadron and so its mission's news is
   * known, nor with a banner, a screen, the down panel, the
   * standings Tab shows, the rotate notice or a part list, which a callout
   * would cover.
   */
  private updateHints(deltaMs: number): void {
    const net = this.net;
    const blocked =
      (net !== undefined && (net.status !== 'online' || net.squadronInfo === undefined)) ||
      this.screenOpen ||
      this.squadronScreen.open ||
      this.sim.downed ||
      this.announcementUntil !== undefined ||
      this.newVersion ||
      this.hudView.dropOpen !== undefined ||
      this.standingsHeld ||
      this.captainShown !== undefined ||
      (this.touchOn && this.portrait.matches);
    if (net?.status === 'online') {
      this.reportHintMoments(net, blocked, deltaMs);
    } else if (net !== undefined) {
      this.hintMemo = { ...this.hintMemo, hullHits: net.hullHitsPastShield };
    }
    // Playing alone, only the gun's hint has its moment: there are no enemies to hit the hull (#606, decision 20).
    const gun = gunMoment({ fireHeld: this.fireHeld, downed: this.sim.downed, weapon: this.sim.ship.loadout.weapon, shots: this.shotsFired }, this.hintShots);
    this.hintShots = this.shotsFired;
    if (gun.due) {
      this.hints.due('gun');
    }
    if (gun.done) {
      this.hints.doneOnceRead('gun');
    }
    const shown = this.hints.step(deltaMs, blocked);
    this.hintView.show(shown, shown !== undefined && this.hintSecondSteps.includes(shown.id));
    const slot = shown === undefined ? undefined : calloutKind(shown.id);
    if (slot !== this.calloutSlot) {
      this.calloutSlot = slot;
      this.updateHudView();
    }
  }

  /** Tells the hints what came and what the player did this frame. */
  private reportHintMoments(net: NetPlay, blocked: boolean, deltaMs: number): void {
    const { ship } = this.sim;
    const view = this.cameras.main.worldView;
    if (!blocked) {
      this.playMs += deltaMs;
    }
    const distance = (p: { x: number; y: number }): number => Math.hypot(p.x - ship.x, p.y - ship.y);
    const moments = hintMoments(
      {
        playMs: this.playMs,
        mapOpen: this.maps.open,
        pickupOnScreen: anyOnScreen(
          this.pickups.items.filter((p) => net.canTake(p)),
          view,
        ),
        partsCollected: net.partsCollected,
        hullHitsPastShield: net.hullHitsPastShield,
        frontShield: ship.loadout.shield === 'front',
        friends: net.friendShips.map((f) => ({
          id: f.id,
          damage: f.damage,
          onScreen: anyOnScreen([f], view),
          near: !this.sim.downed && distance(f) <= REVIVE_RADIUS,
        })),
        ships: net.derelictList.map((d) => ({ id: d.id, held: d.held, onScreen: anyOnScreen([d], view), distance: distance(d) })),
        shipsSaved: net.shipsSaved,
        respawnCharges: net.respawnCharges,
        chargesEarned: net.chargesEarned,
        squadmateOnline: net.squadmateOnline,
        respawnsBeside: net.respawnsBeside,
        zapping: this.zapping,
        dreadnoughtAwake: net.frontier.opened.size > 0,
        missionArrow: this.missionArrowTip !== undefined,
        attackShown: net.shownEvent?.kind === WorldEventKind.ATTACK,
        here: sectorName(ship.x, ship.y),
        mission: net.mission,
        cleared: net.clearedSectors,
        enemiesDestroyed: net.enemiesDestroyed,
        choosesParts: choosesParts(net.unlocks),
      },
      this.hintMemo,
    );
    this.hintMemo = moments.memo;
    this.hintSecondSteps = moments.secondStep;
    for (const id of moments.due) {
      this.hints.due(id, '', moments.atOnce.includes(id));
    }
    for (const id of moments.done) {
      this.hints.done(id);
    }
    for (const id of moments.over) {
      this.hints.over(id);
    }
    for (const part of net.newParts.splice(0)) {
      const callout = newPartCallout(part, net.unlocks);
      if (callout !== undefined) {
        this.hints.due(callout.id, callout.part);
      }
    }
    const open = this.hudView.dropOpen;
    if (open !== undefined) {
      this.hints.done(calloutFor(open));
      this.hints.doneIfShown('parts');
    }
  }

  /**
   * The arrows at the screen's edge, each saying what it points at (#606):
   * gold toward the squadron's mission (#101), red toward an attack and
   * light blue toward a ship that needs help (#102), each while the ship is
   * elsewhere; only the event's toward an event in the mission's sector
   * (#409).
   */
  private drawMissionArrow(): void {
    const g = this.missionArrow.clear();
    const event = this.net?.shownEvent;
    const mission = goldArrowSector(this.net?.mission, event);
    const hud = this.hudBoxes();
    this.missionArrowTip = this.drawArrow(g, this.missionLabel, mission === undefined ? undefined : { sector: mission, label: missionArrowLabel(mission), color: MISSION_COLOR }, hud);
    const arrow = event === undefined ? undefined : { sector: event.sector, ...eventArrow(event) };
    // Each color has a label of its own, made at boot, so a label never redraws for its color.
    this.drawArrow(g, this.attackLabel, arrow?.color === EVENT_COLOR ? arrow : undefined, hud);
    this.drawArrow(g, this.helpLabel, arrow?.color === HELP_COLOR ? arrow : undefined, hud);
  }

  /** What the edge arrows keep clear of, in canvas pixels: the buttons, the page's HUD, the minimap and the text at the bottom right (#606, after the test of #611). */
  private hudBoxes(): ScreenBox[] {
    const version = this.versionLabel?.visible === true && this.versionLabel.text !== '' ? [canvasBox(this.versionLabel)] : [];

    return [...this.touchButtonRects, ...this.pageHudBoxes, ...this.maps.minimapBoxes(), canvasBox(this.hud), ...version];
  }

  /** Reads where the page's HUD sits, in canvas pixels: the panel, the squadmates' cards and the part slots with the bars. */
  private readPageHud(): void {
    const toCanvas = this.scale.width / Math.max(1, window.innerWidth);
    this.pageHudBoxes = PAGE_HUD.flatMap((selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();

      return r === undefined ? [] : [{ x: r.left * toCanvas, y: r.top * toCanvas, width: r.width * toCanvas, height: r.height * toCanvas }];
    });
  }

  /** Draws one edge arrow toward a sector, with its label and color, clear of hud, and gives where its tip is, in canvas pixels. */
  private drawArrow(
    g: Phaser.GameObjects.Graphics,
    label: Phaser.GameObjects.Text,
    target: { sector: string; label: string; color: number } | undefined,
    hud: readonly ScreenBox[],
  ): { x: number; y: number } | undefined {
    const { width, height } = this.scale;
    const dpr = this.dpr();
    const margin = MISSION_ARROW_MARGIN_PX * dpr;
    const pointed = target === undefined ? undefined : missionArrow(this.sim.ship, target.sector, width, height, margin, this.insets);
    label.setVisible(pointed !== undefined);
    if (pointed === undefined || target === undefined) {
      this.edgeArrowBoxes.delete(label);

      return undefined;
    }
    const size = MISSION_ARROW_SIZE_PX * dpr;
    // Measured before it moves, so the label's own size says where it fits.
    label.setText(target.label).setFontSize(HUD_FONT_PX * dpr);
    const footprint = arrowFootprint(pointed.angle, size, MISSION_LABEL_OFFSET, label);
    const at = clearOfHud(pointed, arrowEdge(width, height, margin, this.insets), footprint, hud, EDGE_ARROW_STEP_PX * dpr, EDGE_ARROW_HUD_GAP_PX * dpr);
    this.edgeArrowBoxes.set(label, footprint(at.x, at.y));
    const tip = { x: at.x + Math.cos(at.angle) * size, y: at.y + Math.sin(at.angle) * size };
    const side = (turn: number) => ({ x: at.x + Math.cos(at.angle + turn) * size * 0.7, y: at.y + Math.sin(at.angle + turn) * size * 0.7 });
    const left = side(Math.PI / 2);
    const right = side(-Math.PI / 2);
    g.fillStyle(target.color, 1).fillTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y);
    label.setPosition(at.x - Math.cos(at.angle) * size * MISSION_LABEL_OFFSET, at.y - Math.sin(at.angle) * size * MISSION_LABEL_OFFSET);

    return tip;
  }

  private createBackgrounds(): void {
    this.backgrounds = keys.background.map((key, i) => {
      const layout = this.cache.json.get(keys.layerLayout(key)) as LayerLayout | undefined;
      const texture = layout === undefined ? undefined : this.textures.get(keys.layerFrame(key));
      const pieces = layout !== undefined && texture instanceof Phaser.Textures.DynamicTexture ? { sheet: key, layout, texture } : undefined;
      const sprite = (
        pieces === undefined
          ? this.add.tileSprite(0, 0, VIEW_WIDTH, VIEW_HEIGHT, key, 0)
          : this.add.tileSprite(0, 0, VIEW_WIDTH, VIEW_HEIGHT, pieces.texture)
      ).setScrollFactor(0);
      this.world.add(sprite);

      return { sprite, factor: PARALLAX[i] ?? 0, pieces };
    });
  }

  private createScenery(): void {
    this.sectorLines = this.add.graphics();
    this.world.add(this.sectorLines);
    this.closedLayer = this.add.graphics();
    this.world.add(this.closedLayer);
    this.fieldLayer = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.world.add(this.fieldLayer);
    this.fieldGlow = new FieldGlow(this, this.world, this.fieldLayer);
    for (const rock of asteroidField()) {
      this.world.add(this.add.image(rock.x, rock.y, keys.asteroid).setRotation(rock.rotation).setFlipX(rock.flip));
    }
    this.world.add(this.add.sprite(0, 0, keys.planet).play(keys.planet));
  }

  /** Plays with others once the player has a name; without one it stays single-player. */
  private startNetPlay(): void {
    const token = (this.registry.get('token') as string | undefined) ?? loadToken();
    if (token === undefined) {
      return;
    }
    const version = new VersionCheck({
      build: document.querySelector<HTMLMetaElement>('meta[name="voidmarch-build"]')?.content ?? '',
      page: document,
      storage: () => window.sessionStorage,
      announce: () => {
        this.newVersion = true;
        this.announcement.show(NEW_VERSION_BANNER);
      },
      reload: () => {
        window.location.reload();
      },
      after: (ms, callback) => window.setTimeout(callback, ms),
      noticeMs: NEW_VERSION_NOTICE_MS,
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      version.stop();
    });
    this.net = new NetPlay({
      scene: this,
      ships: this.ships,
      sim: this.sim,
      audio: this.audio,
      url: gameSocketUrl(window.location),
      token,
      format: wireFormatFrom(window.location.search),
      early: this.early,
      labelResolution: () => textResolution(this.cameras.main.zoom),
      onUnknownToken: () => {
        setTokenAside(token);
        window.location.reload();
      },
      onReplaced: () => {
        this.showElsewhere();
      },
      onBuild: (build) => {
        version.welcome(build);
      },
      squadronScreen: this.squadronScreen,
      pickups: this.pickups,
      onCaptain: (spoke) => {
        this.captainSpoke(spoke);
      },
      stutters: this.stutters,
    });
    // Started once the game is ready (readyAfterFirstFrame): its hello puts the ship in the world (#560).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.net?.stop());

    // While the tab is hidden, a worker steps the game so the server keeps us (#57).
    const background = new BackgroundTicker(
      (deltaMs) => {
        this.stepHidden(deltaMs);
      },
      document,
      workerTimer(),
      () => performance.now(),
    );
    background.start();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      background.stop();
    });
  }

  /**
   * One step while the tab is hidden: the ship coasts with nothing held, its
   * state goes to the server, and nothing is drawn. The ship stays in the
   * world, exposed (#57).
   */
  private stepHidden(deltaMs: number): void {
    const { pointerX, pointerY } = this.readInput();
    const idle = { up: false, down: false, left: false, right: false, pointerX, pointerY, fire: false };
    const events = this.sim.advance(deltaMs / 1000, idle, this.net?.squadmateDistance, this.net?.friendDistance);
    this.burstExpired(events);
    this.net?.update(events);
    // Only a hit seen in play brings the front shield hint.
    this.hintMemo = { ...this.hintMemo, hullHits: this.net?.hullHitsPastShield ?? this.hintMemo.hullHits };
    // The first frame drawn after the tab shows again spans the time it was hidden.
    this.autoQuality.frame(deltaMs, 0, performance.now(), false);
    this.refreshDebug();
  }

  private createProjectiles(): void {
    this.projectileSprites = this.sim.projectiles.items.map(() => {
      const sprite = this.add.sprite(0, 0, keys.projectile('autoCannon')).setVisible(false);
      this.world.add(sprite);

      return sprite;
    });
    this.enemyFire = this.add.layer();
    this.world.add(this.enemyFire);
  }

  private createParticles(): void {
    this.muzzleFlash = this.add.particles(0, 0, keys.projectile('bigSpaceGun'), {
      frame: [2, 3, 4],
      lifespan: 120,
      speed: { min: 10, max: 40 },
      scale: { start: 0.35, end: 0 },
      alpha: { start: 0.9, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.puff = this.add.particles(0, 0, keys.projectile('bigSpaceGun'), {
      frame: [6, 7, 8],
      lifespan: 260,
      speed: { min: 15, max: 60 },
      scale: { start: 0.4, end: 0 },
      alpha: { start: 0.8, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    this.world.add([this.muzzleFlash, this.puff]);
  }

  /**
   * Bloom as Phaser's AddEffectBloom draws it, but with its threshold and
   * blur at half the screen's size (#143): the threshold in the halving
   * resample, and the blur added back by the blend, smoothly, with no
   * full-size pass between (#234).
   */
  private createBloom(main: Phaser.Cameras.Scene2D.Camera): void {
    if (!(this.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
      return;
    }
    registerResample(this.renderer);
    registerSmallBlend(this.renderer);
    const bloom = main.filters.external.addParallelFilters();
    bloom.top.add(new Resample(main, BLOOM_SCALE, BLOOM_THRESHOLD));
    this.bloomBlur = bloom.top.addBlur(0, BLOOM_BLUR * BLOOM_SCALE, BLOOM_BLUR * BLOOM_SCALE, 1, 0xffffff, BLOOM_BLUR_STEPS);
    bloom.blend.blendMode = Phaser.BlendModes.ADD;
    bloom.blend.amount = BLOOM_AMOUNT;
    this.bloom = bloom;
  }

  /**
   * The vignette the camera's filter used to draw, as one stretched image of
   * black at its darkness: the same look without a pass over every pixel.
   */
  private createVignette(): Phaser.GameObjects.Image {
    if (!this.textures.exists(VIGNETTE_KEY)) {
      const canvas = document.createElement('canvas');
      canvas.width = VIGNETTE_SIZE;
      canvas.height = VIGNETTE_SIZE;
      canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(vignetteImage(VIGNETTE_SIZE, VIGNETTE)), VIGNETTE_SIZE, VIGNETTE_SIZE), 0, 0);
      this.textures.addCanvas(VIGNETTE_KEY, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }

    return this.add.image(0, 0, VIGNETTE_KEY).setOrigin(0, 0);
  }

  private createCameras(): void {
    const main = this.cameras.main;
    main.setBackgroundColor('#05030a');
    main.startFollow(this.ship.root, true, CAMERA_LERP, CAMERA_LERP);
    main.setRoundPixels(true);
    this.createBloom(main);
    this.vignette = this.createVignette();
    main.ignore(this.vignette);

    // What's left of the text HUD (#91): the F1 and F2 hint (#193, #408), frames per second, and ?diag=1.
    this.hud = this.add
      .text(8, 8, '', { fontFamily: UI_FONT, fontSize: '12px', color: '#d8f8ff', align: 'right' })
      .setOrigin(1, 1)
      .setShadow(1, 1, '#000000', 0);
    main.ignore(this.hud);
    this.createVersionLabel();
    this.downPanel = this.add
      .text(0, 0, '', {
        fontFamily: UI_FONT,
        fontSize: `${String(DOWN_PANEL_FONT_PX)}px`,
        color: '#d8f8ff',
        align: 'center',
        backgroundColor: '#05030acc',
      })
      .setOrigin(0.5, 0)
      .setShadow(1, 1, '#000000', 0)
      .setVisible(false);
    main.ignore(this.downPanel);
    this.downPanelHint = this.add
      .text(0, 0, '', {
        fontFamily: UI_FONT,
        fontSize: `${String(DOWN_PANEL_FONT_PX)}px`,
        color: DIM_CSS,
        align: 'center',
        backgroundColor: '#05030acc',
      })
      .setOrigin(0.5, 0)
      .setShadow(1, 1, '#000000', 0)
      .setVisible(false);
    main.ignore(this.downPanelHint);
    this.bossBar = new BossBarView(this, (object) => main.ignore(object));
    this.missionArrow = this.add.graphics().setDepth(EDGE_ARROW_DEPTH);
    const edgeLabel = (color: number): Phaser.GameObjects.Text =>
      this.add
        .text(0, 0, '', { fontFamily: UI_FONT, fontSize: '12px', color: cssColor(color) })
        .setOrigin(0.5)
        .setShadow(1, 1, '#000000', 0)
        .setDepth(EDGE_ARROW_DEPTH);
    this.missionLabel = edgeLabel(MISSION_COLOR);
    this.attackLabel = edgeLabel(EVENT_COLOR);
    this.helpLabel = edgeLabel(HELP_COLOR);
    main.ignore([this.missionArrow, this.missionLabel, this.attackLabel, this.helpLabel]);
    // Read after the page's layout, only when a box changes size, so no frame waits for it.
    const pageHud = new ResizeObserver(() => {
      this.readPageHud();
    });
    for (const selector of PAGE_HUD) {
      const el = document.querySelector(selector);
      if (el !== null) {
        pageHud.observe(el);
      }
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      pageHud.disconnect();
    });
    this.crosshairView = this.add.graphics().setDepth(CROSSHAIR_DEPTH);
    main.ignore(this.crosshairView);
    this.maps = new MapView(this, this.touchOn, (objects) => main.ignore(objects));
    this.hudCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.hudCamera.ignore(this.world);
  }

  /** The build, made once with its final text, for the HUD camera alone (#442). A click on it does nothing. */
  private createVersionLabel(): void {
    if (this.versionText === undefined) {
      return;
    }
    const style = { fontFamily: UI_FONT, fontSize: `${String(HUD_FONT_PX)}px` };
    this.versionLabel = this.add.text(0, 0, this.versionText, { ...style, color: VERSION_LABEL_CSS }).setShadow(1, 1, '#000000', 0);
    this.cameras.main.ignore(this.versionLabel);
    if (!this.touchOn) {
      this.keyHintMeasure = this.make.text({ text: KEY_HINT, style }, false);
    }
  }

  private createInput(): void {
    const keyboard = this.input.keyboard;
    if (keyboard === null) {
      throw new Error('keyboard input is disabled');
    }
    const codes = Phaser.Input.Keyboard.KeyCodes;
    this.moveKeys = {
      up: keyboard.addKey(codes.W),
      down: keyboard.addKey(codes.S),
      left: keyboard.addKey(codes.A),
      right: keyboard.addKey(codes.D),
    };
    this.input.mouse?.disableContextMenu();

    // Toggles listen to the DOM directly: Phaser's keyboard plugin can replay
    // its queued events more than once per step, cycling a part twice.
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        // A held Tab repeats; left alone, each repeat would move the page's focus.
        if (event.code === 'Tab' && this.standingsHeld) {
          event.preventDefault();
        }

        return;
      }
      const partSlot = PART_KEY_SLOTS.get(event.code);
      if (event.code === 'F9') {
        // Firefox opens its reader view on F9.
        event.preventDefault();
        void this.copyReport().then((copied) => {
          this.reportToast = { text: copied ? REPORT_COPIED : REPORT_NOT_COPIED, until: performance.now() + NOTICE_MS };
          this.updateHud();
        });
      } else if (this.elsewhereScreen.open) {
        this.elsewhereKey(event);
      } else if (event.code === 'F1') {
        // Some browsers open their own help on F1.
        event.preventDefault();
        this.toggleIntro();
      } else if (this.introScreen.open) {
        this.introKey(event);
      } else if (this.hudView.dropOpen !== undefined && event.code === 'Escape') {
        this.hudView.close();
      } else if (this.settingsScreen.open) {
        this.settingsKey(event);
      } else if (this.victoryScreen.open) {
        this.victoryKey(event);
      } else if (this.squadronScreen.reopened) {
        this.squadronKey(event);
      } else if (this.maps.open) {
        this.mapKey(event);
      } else if (event.code === 'KeyM' && this.canOpenMap()) {
        this.maps.toggle();
      } else if (event.code === 'Tab' && !this.squadronScreen.open) {
        event.preventDefault();
        this.standingsHeld = true;
      } else if (event.code === 'KeyO') {
        this.openVictory();
      } else if (event.code === 'KeyC') {
        this.openSquadrons();
      } else if (event.code === 'F2') {
        event.preventDefault();
        this.openSettings();
      } else if (partSlot !== undefined) {
        this.tapPartKey(partSlot);
      } else {
        this.handleDebugKey(event.code, event.shiftKey);
      }
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code === 'Tab') {
        this.standingsHeld = false;
      }
    };
    // Letting go of Tab, or of the fire button, in another window never reaches us.
    const onBlur = (): void => {
      this.standingsHeld = false;
      this.dropFire();
    };
    // A click on the open full map sends the squadron there (#100, decision 10).
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (this.touchOn) {
        // Touches are the touch controls' own (#180).
        return;
      }
      // A release the page never sees leaves it set.
      this.switchPressed = false;
      if (buttonAt(this.touchButtonRects, pointer.x, pointer.y)?.button === 'fullscreen') {
        this.switchPressed = true;
        switchFullscreen(fullscreenState() !== true);

        return;
      }
      this.requestLock(pointer);
      const sector = this.maps.pick(pointer.x, pointer.y, this.net?.clearedSectors ?? new Set(), this.net?.frontier ?? ALL_OPEN, this.net?.attackSector);
      if (sector !== undefined) {
        this.net?.pickMission(sector);
      }
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, () => {
      this.switchPressed = false;
    });
    const onMouseMove = (event: MouseEvent): void => {
      this.moveLockedCrosshair(event);
    };
    const onLockChange = (): void => {
      this.lockChanged();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onLockChange);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      if (this.pointerLocked) {
        document.exitPointerLock();
      }
    });
  }

  /** The full map opens online, and not over the join screen, where the keys and the mouse are its own. */
  private canOpenMap(): boolean {
    return this.net?.status === 'online' && !this.squadronScreen.open;
  }

  /** Reopens the join screen to move to another squadron, only while down (#45, decision 3), and not over another screen. */
  private openSquadrons(): void {
    if (!this.sim.downed || this.screenOpen) {
      return;
    }
    if (this.net?.openSquadrons() === true) {
      this.hudView.close();
    }
  }

  /** A key while the join screen is reopened: C and Esc close it without moving, the form has Tab and Enter, and the rest wait. */
  private squadronKey(event: KeyboardEvent): void {
    if (event.code === 'KeyC' || event.code === 'Escape') {
      this.squadronScreen.hide();
    }
  }

  /** A key while the full map is open: M and Esc close it, and the rest wait. */
  private mapKey(event: KeyboardEvent): void {
    if (event.code === 'KeyM' || event.code === 'Escape') {
      event.preventDefault();
      this.maps.close();
    }
  }

  /**
   * Draws the edges of the sectors near the view and shades the closed ones
   * (#123), only when those sectors or the frontier change: Phaser redraws a
   * Graphics' every shape every frame (#265).
   */
  private drawSectors(): void {
    const version = this.net?.frontierVersion ?? 0;
    const frontier = this.net?.frontier ?? ALL_OPEN;
    if (version !== this.closedDrawn) {
      this.closedDrawn = version;
      this.closedSides = closedEdges(frontier);
    }
    const { worldView } = this.cameras.main;
    const names = sectorsInView({
      left: worldView.x - SECTOR_VIEW_MARGIN,
      top: worldView.y - SECTOR_VIEW_MARGIN,
      right: worldView.right + SECTOR_VIEW_MARGIN,
      bottom: worldView.bottom + SECTOR_VIEW_MARGIN,
    });
    const key = `${String(version)} ${names.join(',')}`;
    if (key === this.sectorsDrawn) {
      return;
    }
    this.sectorsDrawn = key;
    const lines = this.sectorLines.clear().lineStyle(1, SECTOR_LINE_COLOR, SECTOR_LINE_ALPHA);
    const shade = this.closedLayer.clear();
    for (const name of names) {
      const corners = sectorCorners(name);
      polygon(lines, corners).strokePath();
      if (!sectorOpen(name, frontier)) {
        polygon(shade.fillStyle(0x000000, CLOSED_SHADE_ALPHA), corners).fillPath();
      }
    }
  }

  /** Draws the force field along the closed sides near the ship, and zaps while the ship is in its push-back band (#127). */
  private drawField(time: number): void {
    const g = this.fieldLayer.clear();
    const ship = this.sim.ship;
    const { worldView } = this.cameras.main;
    const view = { left: worldView.x, top: worldView.y, right: worldView.right, bottom: worldView.bottom };
    this.fieldGlow.begin();
    for (const { samples, first, nx, ny } of fieldSides(this.closedSides, ship, time / 1000, view)) {
      if (this.effects) {
        for (const s of samples) {
          this.fieldGlow.add(s.x, s.y, 1 + s.flare, fieldColor(s.flare), FIELD_GLOW_ALPHA * s.flicker * (1 + s.flare * 3));
        }
      }
      samples.forEach((s, at) => {
        const i = first + at;
        const prev = samples[at - 1];
        if (prev === undefined) {
          return;
        }
        g.lineStyle(1, fieldColor(s.flare), Math.min(1, FIELD_STRAND_ALPHA * s.flicker * (1 + s.flare * 1.2)));
        g.lineBetween(prev.x, prev.y, s.x, s.y);
        if (!this.effects) {
          return;
        }
        g.lineStyle(1, fieldColor(s.flare / 2), Math.min(1, FIELD_STRAND_ALPHA * 0.6 * s.flicker * (1 + s.flare * 1.5)));
        g.lineBetween(prev.x2, prev.y2, s.x2, s.y2);
        if (s.flare > 0.3 && sparks(i, time / 1000)) {
          const jump = Math.sin(i + time / 25) * FIELD_SPARK_JUMP;
          g.fillStyle(FIELD_SPARK_COLOR, s.flare).fillRect(s.x + nx * jump, s.y + ny * jump, 1, 1);
        }
      });
    }
    this.fieldGlow.end();
    const volume = zapVolume(nearestSide(this.closedSides, ship), this.sim.downed);
    this.zapping = volume > 0;
    if (volume > 0 && time - this.lastZap >= FIELD_ZAP_EVERY_MS) {
      this.lastZap = time;
      this.fieldZaps++;
      this.audio.fieldZap(volume);
    }
  }

  /** Draws the maps, and hides the HUD's lines under the open full map (#100, decision 9). */
  private drawMaps(): void {
    const now = performance.now();
    // The full map answers the mouse, so it draws every frame; the minimap alone needs far less.
    if (this.maps.open || now - this.mapsDrawnAt >= MINIMAP_REDRAW_MS) {
      this.mapsDrawnAt = now;
      const net = this.net;
      const state = net?.status === 'online' ? net.mapState(this.sim.ship) : undefined;
      this.maps.draw(state, net?.mapName ?? '', now);
      this.debug.droppedOnMap = state?.dropped.length ?? 0;
    }
    const alpha = this.maps.open ? 0 : 1;
    for (const o of [this.hud, this.missionArrow, this.missionLabel, this.attackLabel, this.helpLabel]) {
      o.setAlpha(alpha);
    }
    this.versionLabel?.setAlpha(alpha);
  }

  /** Opens the victory screen once the season is won (#156), over the map. */
  private openVictory(): void {
    const result = this.net?.seasonResult;
    if (result === undefined) {
      return;
    }
    this.maps.close();
    this.victoryScreen.show(result, this.net?.playerId);
  }

  /** Opens the victory screen when the season is won, after the last boss's last words (#417), or for a joiner seeing a won season the first time (#156). */
  private openVictoryIfDue(): void {
    if (!this.captainTalk.lastWords && this.net?.takeVictory() === true) {
      this.openVictory();
    }
  }

  /** Shows the season so far on the join screen while it's up, and above the down panel while down (#167). */
  private updateStandings(): void {
    const net = this.net;
    const players = net?.standings ?? [];
    for (const [panel, show] of [
      [this.standingsJoin, this.squadronScreen.open],
      // Holding Tab shows it too, in the same place (#167, decision 6).
      // Under the reopened join screen, its own copy shows instead.
      [this.standingsDown, (this.sim.downed || this.standingsHeld) && !this.squadronScreen.open],
    ] as const) {
      panel.update(show, players, net?.playerId, net?.seasonStarted ?? 0, net?.standingsVersion ?? 0);
    }
  }

  /** A key while the victory screen is open: O and Esc close it, and the rest wait. */
  private victoryKey(event: KeyboardEvent): void {
    if (event.code === 'KeyO' || event.code === 'Escape') {
      this.victoryScreen.hide();
    }
  }

  /**
   * Whether a screen or the full map covers the game, so the ship holds still
   * and the touch controls hide. The join screen counts only when reopened:
   * a joining ship flies while its player picks.
   */
  private get screenOpen(): boolean {
    return (
      this.maps.open ||
      this.victoryScreen.open ||
      this.settingsScreen.open ||
      this.introScreen.open ||
      this.squadronScreen.reopened ||
      this.elsewhereScreen.open
    );
  }

  /** Another tab took the game over: every other screen, map and list closes under the one that says so. */
  private showElsewhere(): void {
    this.introScreen.hide();
    this.closeSettings();
    this.victoryScreen.hide();
    this.maps.close();
    this.hudView.close();
    this.standingsHeld = false;
    this.elsewhereScreen.show(this.touchOn, () => {
      this.net?.playHere();
    });
  }

  /** A key while another tab plays: Enter plays here, and the rest wait. */
  private elsewhereKey(event: KeyboardEvent): void {
    if (event.code === 'Enter' || event.code === 'NumpadEnter') {
      event.preventDefault();
      this.elsewhereScreen.choose();
    }
  }

  /** Opens the long intro screen in place of any other screen, map or list, turns the short one into it, or closes it. */
  private toggleIntro(): void {
    if (this.introScreen.shown === 'short') {
      this.introScreen.expand();

      return;
    }
    if (this.introScreen.open) {
      this.introScreen.hide();

      return;
    }
    this.closeSettings();
    this.victoryScreen.hide();
    this.maps.close();
    this.hudView.close();
    this.standingsHeld = false;
    this.introScreen.show(this.touchOn);
  }

  /** A key while the intro screen is open: Esc closes it, and the rest wait. */
  private introKey(event: KeyboardEvent): void {
    if (event.code === 'Escape') {
      this.introScreen.hide();
    }
  }

  private get pointerLocked(): boolean {
    return document.pointerLockElement === this.game.canvas;
  }

  /** Whether a click in the game should keep the mouse in the window (#408): not with touch, and not while a screen wants the cursor. */
  private get lockWanted(): boolean {
    return this.displaySettings.pointerLock && !this.touchOn && !this.screenOpen && !this.squadronScreen.open;
  }

  /** Asks the browser to keep the mouse in, on a click on the game itself; a refusal leaves the cursor as it is. */
  private requestLock(pointer: Phaser.Input.Pointer): void {
    if (!this.lockWanted || this.pointerLocked || pointer.wasTouch || pointer.event.target !== this.game.canvas) {
      return;
    }
    this.lockStart = { x: pointer.x, y: pointer.y };
    Promise.resolve(this.game.canvas.requestPointerLock()).catch(() => undefined);
  }

  /** Keeps the crosshair, and where it is to start, at the same place when the view resizes, as it does going fullscreen. */
  private keepCrosshairInPlace(previousWidth: number, previousHeight: number): void {
    const { width, height } = this.scale;
    if (this.crosshair !== undefined) {
      this.crosshair = rescalePoint(this.crosshair, previousWidth, previousHeight, width, height);
    }
    if (this.lockStart !== undefined) {
      this.lockStart = rescalePoint(this.lockStart, previousWidth, previousHeight, width, height);
    }
  }

  private moveLockedCrosshair(event: MouseEvent): void {
    if (this.crosshair === undefined || !this.pointerLocked) {
      return;
    }
    const { width, height, displayScale } = this.scale;
    this.crosshair = moveCrosshair(this.crosshair, event.movementX, event.movementY, displayScale.x, width, height);
  }

  /**
   * The mouse was kept in, or let go. Let go with nothing over the game and
   * the window still in focus, it was Esc: the part list closes, and nothing
   * opens; F2 opens the settings (#408).
   */
  private lockChanged(): void {
    if (this.pointerLocked) {
      this.crosshair = this.lockStart ?? { x: this.scale.width / 2, y: this.scale.height / 2 };

      return;
    }
    this.dropFire();
    if (this.crosshair === undefined) {
      return;
    }
    this.crosshair = undefined;
    if (this.screenOpen || this.squadronScreen.open || !document.hasFocus()) {
      return;
    }
    this.hudView.close();
  }

  /** Stops firing until the next press, for a release the page may never see. */
  private dropFire(): void {
    for (const pointer of this.input.manager.pointers) {
      pointer.primaryDown = false;
    }
  }

  private drawCrosshair(): void {
    const g = this.crosshairView.clear();
    if (this.crosshair === undefined) {
      return;
    }
    const cell = crosshairCell(this.cameras.main.zoom, this.cssRatio());
    const x = Math.round(this.crosshair.x - cell / 2);
    const y = Math.round(this.crosshair.y - cell / 2);
    g.fillStyle(0x000000, CROSSHAIR_EDGE_ALPHA);
    for (const [dx, dy] of CROSSHAIR_EDGE) {
      g.fillRect(x + dx * cell, y + dy * cell, cell, cell);
    }
    g.fillStyle(CROSSHAIR_COLOR, 1);
    for (const [dx, dy] of CROSSHAIR_CELLS) {
      g.fillRect(x + dx * cell, y + dy * cell, cell, cell);
    }
  }

  /** Opens the settings screen (#145), unless the join screen is up. */
  private openSettings(): void {
    if (this.squadronScreen.open) {
      return;
    }
    this.settingsScreen.show(optionRows(this.options()));
  }

  /** Closes the settings screen, and stops firing: a press on a slider also reaches the game, and may still be held (#438). */
  private closeSettings(): void {
    if (this.settingsScreen.open) {
      this.dropFire();
    }
    this.settingsScreen.hide();
  }

  /** A key while the settings screen is open: F2 or Esc closes it, the arrows and Enter are its own, and the rest wait. */
  private settingsKey(event: KeyboardEvent): void {
    if (event.code === 'Escape' || event.code === 'F2') {
      event.preventDefault();
      this.closeSettings();
    } else {
      this.settingsScreen.key(event);
    }
  }

  /** The settings screen's options, as they are now. */
  private options(): Options {
    return {
      sound: this.audioSettings.sound,
      music: this.audioSettings.music,
      controls: this.sim.controlMode,
      snapRotation: this.sim.ship.rotationSnap !== 0,
      effects: { picked: this.effectsOffAsked ? false : this.effectsPicked, auto: this.autoEffects() },
      fpsCap: this.displaySettings.fpsCap,
      resolution: { picked: this.displaySettings.resolution === 'auto' ? undefined : this.displaySettings.resolution, auto: this.autoLowShown() ? 'low' : 'full' },
      pixelPerfect: this.displaySettings.pixelPerfect,
      mouseLock: this.displaySettings.pointerLock,
      hints: this.hints.on,
      taunts: this.taunts,
    };
  }

  /** Changes one option to its next value, an arrow's way or to where its slider is, applies it at once and remembers it (#145). */
  private setOption(id: OptionId, how: RowChange): void {
    const next = how === 0 ? changeOption(this.options(), id) : typeof how === 'number' ? stepOption(this.options(), id, how) : slideOption(this.options(), id, how.volume);
    if (restartsAuto(id)) {
      this.autoQuality.reset();
    }
    switch (id) {
      case 'sound':
        this.audio.setSoundVolume(next.sound);
        saveAudioSettings(this.audioSettings);
        break;
      case 'music':
        this.audio.setMusicVolume(next.music);
        saveAudioSettings(this.audioSettings);
        break;
      case 'controls':
        this.sim.controlMode = next.controls;
        saveControlMode(next.controls);
        break;
      case 'snapRotation':
        this.sim.setRotationSnap(next.snapRotation ? ROTATION_SNAP_STEPS : 0);
        break;
      case 'effects':
        this.effectsOffAsked = false;
        this.effectsPicked = next.effects.picked;
        if (next.effects.picked === undefined) {
          this.forgetAutoStep('effects');
        }
        this.setEffects(this.effectsShown());
        break;
      case 'fpsCap':
        this.displaySettings = { ...this.displaySettings, fpsCap: next.fpsCap };
        saveDisplaySettings(this.displaySettings);
        this.game.loop.setFPSLimit(next.fpsCap ? FPS_CAP : 0);
        break;
      case 'resolution':
        this.displaySettings = { ...this.displaySettings, resolution: next.resolution.picked ?? 'auto' };
        saveDisplaySettings(this.displaySettings);
        if (next.resolution.picked === undefined) {
          this.forgetAutoStep('resolution');
        }
        this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
        // The window fit in main.ts reads the resolution drawn and resizes the canvas.
        window.dispatchEvent(new Event('resize'));
        break;
      case 'pixelPerfect':
        this.displaySettings = { ...this.displaySettings, pixelPerfect: next.pixelPerfect };
        saveDisplaySettings(this.displaySettings);
        // The canvas keeps its size, so no resize event comes.
        this.resize();
        break;
      case 'mouseLock':
        this.displaySettings = { ...this.displaySettings, pointerLock: next.mouseLock };
        saveDisplaySettings(this.displaySettings);
        this.hintView.setMouseKept(next.mouseLock);
        break;
      case 'hints':
        this.hints.setOn(next.hints);
        break;
      case 'taunts':
        this.taunts = next.taunts;
        saveTaunts(next.taunts);
        if (!next.taunts) {
          this.captainTalk.clear();
        }
        break;
    }
    if (id === 'snapRotation' || id === 'effects') {
      saveViewSettings({ snapRotation: next.snapRotation, effects: this.effectsPicked });
    }
    this.settingsScreen.update(optionRows(this.options()));
    this.updateHud();
  }

  /** The parts 1/2/3 and the drop-ups choose from (#191): the player's own, or undefined for every part where anything goes. */
  private get ownedUnlocks(): ReadonlyMap<PartId, number> | undefined {
    return this.partKeys ? undefined : (this.net?.unlocks ?? defaultUnlocks());
  }

  /** Fits a part picked from a slot's drop-up (#191). */
  private fitPart(kind: SlotKind, part: string): void {
    const { loadout } = this.sim.ship;
    if (loadout[kind] === part || this.sim.downed) {
      return;
    }
    this.fit({ ...loadout, [kind]: part });
    this.applyLoadout();
    if (kind === 'shield') {
      this.audio.shieldSwitched();
    } else {
      this.audio.partSwitched();
    }
  }

  /** Anything goes in development and offline: 1/2/3 cycle every part, and F3 shows frames per second (#91, #191). */
  private get partKeys(): boolean {
    return this.net?.status !== 'online' || this.net.development;
  }

  /** A tap of 1, 2 or 3 (#259): fit that slot's next part, and show its list for a while. */
  private tapPartKey(kind: SlotKind): void {
    this.hudView.show(kind);
    this.partList.tapped(kind, performance.now());
    this.cyclePart(kind);
  }

  /** Every frame: the list a tap showed closes once the taps stop. */
  private updatePartList(): void {
    if (this.partList.due(performance.now(), this.hudView.dropOpen)) {
      this.hudView.close();
      this.updateHud();
    }
  }

  /** Fits a slot's next part (#191), and redraws the HUD. */
  private cyclePart(kind: SlotKind): void {
    const { loadout } = this.sim.ship;
    const owned = this.ownedUnlocks;
    switch (kind) {
      case 'weapon':
        this.fit({ ...loadout, weapon: nextPart(WEAPONS, loadout.weapon, owned) });
        break;
      case 'engine':
        this.fit({ ...loadout, engine: nextPart(ENGINES, loadout.engine, owned) });
        break;
      case 'shield':
        this.fit({ ...loadout, shield: nextPart(SHIELDS, loadout.shield, owned) });
        break;
    }
    this.applyLoadout();
    if (kind === 'shield') {
      this.audio.shieldSwitched();
    } else {
      this.audio.partSwitched();
    }
  }

  private handleDebugKey(code: string, shift: boolean): void {
    if (!this.partKeys && code === 'F3') {
      return;
    }
    switch (code) {
      case 'KeyK':
        this.net?.devStartAttack(shift ? DEV_SHORT_ATTACK_SECONDS : 0);
        break;
      case 'KeyY':
        this.net?.devSeasonWon();
        break;
      case 'KeyU':
        this.net?.devStartRaid();
        break;
      case 'KeyI':
        this.net?.devRaiseWeapon();
        break;
      case 'F3':
        this.showFps = !this.showFps;
        this.updateHud();
        break;
      case 'KeyH':
        this.respawn(false);
        break;
      case 'KeyJ':
        this.respawn(true);
        break;
      default:
    }
  }

  /** Canvas pixels per CSS pixel, for sizing the HUD: the device's at full resolution, fewer at a lower one (#143, #601). */
  private dpr(): number {
    const ratio = this.cssRatio();

    // On a phone the drawn UI shrinks with the touch controls, to leave room to play (#180, decision 7).
    return this.touchOn ? touchUnit(this.scale.height, ratio) : ratio;
  }

  /** The canvas pixels per CSS pixel. */
  private cssRatio(): number {
    return this.renderSize().ratio;
  }

  /** The canvas's size and zooms for the window, as main.ts sizes it. */
  private renderSize(): RenderSize {
    return renderSize(window.innerWidth, window.innerHeight, window.devicePixelRatio, this.drawn ?? 'full', this.displaySettings.pixelPerfect);
  }

  /** Whether the effects show: off for `?effects=0`, else the player's pick, or Auto's (#234, #601). */
  private effectsShown(): boolean {
    return !this.effectsOffAsked && (this.effectsPicked ?? this.autoEffects());
  }

  /** Auto's effects: off where WebGL draws in software (#234), or once Auto turned them off (#601). */
  private autoEffects(): boolean {
    return !this.drawsInSoftware() && !this.autoSteps.effects;
  }

  /** Whether WebGL draws in software, unless `?slow` pretends a graphics card. */
  private drawsInSoftware(): boolean {
    return this.softwareRenderer && !this.pretendingSlow;
  }

  /** Whether the game draws without WebGL, unless `?slow` pretends a graphics card, as on CI's Firefox. */
  private drawsOnCanvas(): boolean {
    return this.rendererLabel === CANVAS_RENDERER && !this.pretendingSlow;
  }

  /** The rate `?slow` pretends the game runs at, on a development server only (#601). */
  private slowFps(): number | undefined {
    return this.net?.development === true ? this.askedSlowFps : undefined;
  }

  /**
   * Feeds Auto a frame that took ms, until now, and takes the step it asks
   * for (#601). The effects go off at once; the resolution waits for a calm
   * moment, since changing it costs a long frame (decision 12).
   */
  private judgeQuality(ms: number, now: number): void {
    const slow = this.slowFps();
    if (slow !== undefined && !this.pretendingSlow) {
      this.pretendingSlow = true;
      this.setEffects(this.effectsShown());
    }
    const screen = this.openScreen();
    const counts = frameCounts({ hidden: document.hidden, focused: document.hasFocus(), screen });
    this.autoQuality.frame(slow === undefined ? ms : Math.max(ms, 1000 / slow), slow === undefined ? this.cpuMs : 0, now, counts);
    const waiting = this.autoQuality.waiting;
    if (waiting === undefined && !this.autoQuality.full) {
      return;
    }
    const can = autoCandidates({
      resolution: this.displaySettings.resolution === 'auto' ? undefined : this.displaySettings.resolution,
      effects: this.effectsOffAsked ? false : this.effectsPicked,
      effectsOn: this.effects,
      steps: this.autoSteps,
      lowerResolution: this.hasLowerResolution(),
      softwareRenderer: this.drawsInSoftware(),
      canvasRenderer: this.drawsOnCanvas(),
    });
    if (waiting !== undefined) {
      if (!can.resolution) {
        this.autoQuality.reset();
      } else if (calmMoment(screen, this.net?.enemyDistance(this.sim.ship.x, this.sim.ship.y) ?? Infinity)) {
        this.takeAutoStep('resolution', waiting, now);
      }

      return;
    }
    const displayFps = slow === undefined ? this.displayRate.fps : AUTO_TARGET_FPS;
    const step = this.autoQuality.check(now, displayFps, can);
    if (step === undefined) {
      return;
    }
    const reason = { fps: this.autoQuality.fps ?? 0, displayFps, cpuMs: this.autoQuality.cpuMs ?? 0 };
    this.autoQuality.reset();
    if (step === 'resolution') {
      this.autoQuality.wait(reason);
    } else {
      this.takeAutoStep(step, reason, now);
    }
  }

  /** Turns step down for reason, remembers it in this browser, and tells the player and the debug report (#601, decisions 11 and 13). */
  private takeAutoStep(step: AutoStep, reason: AutoReason, now: number): void {
    this.stutters.autoStep({ step, ...reason }, now);
    this.autoSteps = { ...this.autoSteps, [step]: true };
    saveAutoStep(step, Date.now(), this.rendererLabel);
    if (step === 'resolution') {
      this.stutters.mark('auto resolution');
      this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
      // The window fit in main.ts reads the resolution drawn and resizes the canvas.
      window.dispatchEvent(new Event('resize'));
    } else {
      this.setEffects(this.effectsShown());
    }
    // The frames until the change are of the old setting.
    this.autoQuality.reset();
    this.net?.say(autoNotice(step, this.touchOn));
    if (this.settingsScreen.open) {
      this.settingsScreen.update(optionRows(this.options()));
    }
  }

  /** Whether the screen is above 1080p, where Auto has a lower resolution (#601, decision 6). */
  private hasLowerResolution(): boolean {
    const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;

    return autoLowZoom(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr)) !== undefined;
  }

  /** Whether Auto draws its lower resolution now: once it took that step, on a screen above 1080p (#601, decision 6). */
  private autoLowShown(): boolean {
    return this.autoSteps.resolution && this.hasLowerResolution();
  }

  /** Forgets Auto's step, as when the player picks Auto again (#601, decision 11). */
  private forgetAutoStep(step: AutoStep): void {
    this.autoSteps = { ...this.autoSteps, [step]: false };
    forgetAutoStep(step);
  }

  /** Fits a loadout, each part at the tier this player owns it at. */
  private fit(loadout: Loadout): void {
    this.sim.setLoadout(withTiers(loadout, this.net?.unlocks ?? new Map()));
    this.net?.sendStateNow();
  }

  private applyLoadout(): void {
    const { weapon, engine } = this.sim.ship.loadout;
    this.stutters.mark(`loadout ${weapon}`);
    this.shownLoadout = loadoutKey(this.sim.ship.loadout);
    this.ship.setLoadout(this.sim.ship.loadout);
    this.weaponFrames = new WeaponAnimator(weaponTiming(weapon));
    this.audio.setEngine(engine);
    this.updateHud();
  }

  private resize(): void {
    this.stutters.mark('resize');
    this.autoQuality.pause(performance.now(), AUTO_RESIZE_PAUSE_MS);
    const { width, height } = this.scale;
    // At full resolution width and height are device pixels (see display.ts), so a whole zoom makes
    // every art pixel a whole number of device pixels.
    const zoom = this.renderSize().cameraZoom;
    // Centered at once: the follow eases, and would slide the ship in from the old middle (#444).
    this.cameras.main.setZoom(zoom).centerOn(this.ship.root.x, this.ship.root.y);
    this.insets = this.safeInsets();
    this.readPageHud();
    if (this.touchOn) {
      this.publishTouchLayout();
    }
    const effectScale = zoom / EFFECT_ZOOM;
    if (this.bloomBlur !== undefined) {
      this.bloomBlur.x = BLOOM_BLUR * effectScale * BLOOM_SCALE;
      this.bloomBlur.y = BLOOM_BLUR * effectScale * BLOOM_SCALE;
    }
    this.hudCamera.setSize(width, height);
    if (this.crosshair !== undefined) {
      this.crosshair = moveCrosshair(this.crosshair, 0, 0, 1, width, height);
    }
    this.vignette.setDisplaySize(width, height);
    this.hintView.layout(zoom / this.cssRatio());
    this.captainBox.layout();
    const dpr = this.dpr();
    this.hud.setFontSize(HUD_FONT_PX * dpr);
    this.versionLabel?.setFontSize(HUD_FONT_PX * dpr);
    this.keyHintMeasure?.setFontSize(HUD_FONT_PX * dpr);
    this.layoutHud();
    this.maps.resize(width, height, dpr);
    this.bossBar.resize(width, dpr);
    this.downPanel.setFontSize(DOWN_PANEL_FONT_PX * dpr).setPosition(width / 2, height * DOWN_PANEL_Y);
    this.downPanelHint.setFontSize(DOWN_PANEL_FONT_PX * dpr);
    this.layoutDownPanel();
    this.announcement.layout(
      { fontPx: DOWN_PANEL_FONT_PX, paddingXPx: DOWN_PANEL_PADDING_X, paddingYPx: DOWN_PANEL_PADDING_Y },
      dpr / this.cssRatio(),
    );
    for (const { sprite } of this.backgrounds) {
      sprite.setPosition(width / 2, height / 2).setSize(Math.ceil(width / zoom), Math.ceil(height / zoom));
    }
  }

  /** Turns the touch controls on (#180): screen-relative sticks, their view, and the canvas's touches. */
  private createTouch(): void {
    this.sim.controlMode = 'screen';
    document.body.classList.add('touch');
    this.touchView = new TouchView(this, (object) => {
      this.cameras.main.ignore(object);
    });
    const canvas = this.game.canvas;
    const at = (t: Touch): Point => {
      const r = canvas.getBoundingClientRect();

      return { x: ((t.clientX - r.left) * canvas.width) / r.width, y: ((t.clientY - r.top) * canvas.height) / r.height };
    };
    const onStart = (event: TouchEvent): void => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        this.touchStart(t.identifier, at(t));
      }
    };
    const onMove = (event: TouchEvent): void => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        const p = at(t);
        this.touch.moveTo(t.identifier, p.x, p.y);
      }
    };
    const onEnd = (event: TouchEvent): void => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        this.touchEnd(t.identifier);
      }
    };
    const onBlur = (): void => {
      this.touch.clear();
    };
    canvas.addEventListener('touchstart', onStart, { passive: false });
    canvas.addEventListener('touchmove', onMove, { passive: false });
    canvas.addEventListener('touchend', onEnd, { passive: false });
    canvas.addEventListener('touchcancel', onEnd, { passive: false });
    window.addEventListener('blur', onBlur);
    // A tap on the victory screen closes it; it has nothing else to tap.
    const victory = document.querySelector('#victory-form');
    const closeVictory = (): void => {
      this.victoryScreen.hide();
    };
    victory?.addEventListener('click', closeVictory);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('touchstart', onStart);
      canvas.removeEventListener('touchmove', onMove);
      canvas.removeEventListener('touchend', onEnd);
      canvas.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('blur', onBlur);
      victory?.removeEventListener('click', closeVictory);
    });
  }

  /** Tells the page's stylesheet where the touch buttons sit, so the boxes over the game keep clear of them (#549). */
  private publishTouchLayout(): void {
    const { edge, topRowBottom, respawnTop } = touchLayout(this.scale.height, this.cssRatio());
    const root = document.documentElement.style;
    root.setProperty('--touch-edge', `${String(edge)}px`);
    root.setProperty('--touch-top-row', `${String(topRowBottom)}px`);
    root.setProperty('--touch-respawn-row', `${String(respawnTop)}px`);
  }

  /** The safe area's insets (the notch, the round corners, the home bar), in canvas pixels, from the page's safe-area probe. */
  private safeInsets(): Insets {
    const probe = document.querySelector('#safe-area');
    if (probe === null) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const style = getComputedStyle(probe);
    const toCanvas = this.scale.width / Math.max(1, window.innerWidth);
    const side = (css: string) => parseFloat(css) * toCanvas || 0;

    return { top: side(style.paddingTop), right: side(style.paddingRight), bottom: side(style.paddingBottom), left: side(style.paddingLeft) };
  }

  /** A touch lands: it closes an open screen (the join screen only when reopened) or map, picks a sector, or starts a stick, a button or the map. */
  private touchStart(id: number, p: Point): void {
    if (this.elsewhereScreen.open) {
      // Only Play here takes the game back, so a stray tap doesn't push the other tab out.
      return;
    }
    if (this.introScreen.open) {
      this.introScreen.hide();

      return;
    }
    if (this.settingsScreen.open) {
      this.closeSettings();

      return;
    }
    if (this.victoryScreen.open) {
      this.victoryScreen.hide();

      return;
    }
    if (this.squadronScreen.reopened) {
      this.squadronScreen.hide();

      return;
    }
    if (this.maps.open) {
      const sector = this.maps.pick(p.x, p.y, this.net?.clearedSectors ?? new Set(), this.net?.frontier ?? ALL_OPEN, this.net?.attackSector);
      if (sector !== undefined) {
        this.net?.pickMission(sector);
      } else if (!this.maps.onFull(p.x, p.y)) {
        this.maps.close();
      }

      return;
    }
    this.touch.start(id, p.x, p.y, this.scale.width, this.touchButtonRects, this.maps.onMinimap(p.x, p.y), this.dpr());
  }

  /** A touch lifts: a button does its job on release, like its key. */
  private touchEnd(id: number): void {
    switch (this.touch.end(id)) {
      case 'settings':
        this.openSettings();
        break;
      case 'help':
        this.toggleIntro();
        break;
      case 'respawnHome':
        this.respawn(false);
        break;
      case 'respawnBeside':
        this.respawn(true);
        break;
      case 'squadron':
        this.openSquadrons();
        break;
      case 'fullscreen':
        switchFullscreen(fullscreenState() !== true);
        break;
      case 'map':
        if (this.canOpenMap()) {
          this.maps.toggle();
        }
        break;
      case 'move':
      case 'aim':
      case undefined:
        break;
    }
  }

  /** The touch sticks as input (#180): the left one moves, and the right one aims and fires while pushed. */
  private readTouch(): InputSnapshot {
    const { x, y, angle } = this.sim.ship;
    const move = this.touch.stick('move');
    const aim = this.touch.aim() ?? { x: Math.cos(angle), y: Math.sin(angle) };

    return {
      up: false,
      down: false,
      left: false,
      right: false,
      moveX: move.x,
      moveY: move.y,
      pointerX: x + aim.x * TOUCH_AIM_REACH,
      pointerY: y + aim.y * TOUCH_AIM_REACH,
      fire: this.touch.firing,
    };
  }

  /** Lays out and draws the touch buttons and sticks, or with a mouse the fullscreen switch while the mouse is free (#408); none over a screen or the full map. */
  private drawTouch(): void {
    if (this.touchView === undefined) {
      return;
    }
    const ratio = this.cssRatio();
    if (!this.touchOn) {
      const covered = this.screenOpen || this.squadronScreen.open || this.pointerLocked;
      this.touchButtonRects = covered ? [] : mouseButtons({ height: this.scale.height, dpr: ratio, fullscreen: fullscreenState(), insetLeft: this.insets.left });
      this.touchView.draw(this.touch, this.touchButtonRects, touchUnit(this.scale.height, ratio));
      // A hand over the switch, as over the page's buttons; the page's CSS gives the crosshair elsewhere.
      const cursor = buttonAt(this.touchButtonRects, this.input.activePointer.x, this.input.activePointer.y) === undefined ? '' : 'pointer';
      if (this.game.canvas.style.cursor !== cursor) {
        this.game.canvas.style.cursor = cursor;
      }

      return;
    }
    this.touchButtonRects = this.screenOpen
      ? []
      : touchButtons({
          width: this.scale.width,
          height: this.scale.height,
          dpr: ratio,
          down: this.sim.downed,
          canRespawn: this.sim.canRespawn,
          beside: this.net?.nearestSquadmate()?.name,
          charges: this.net?.respawnCharges ?? 0,
          squadron: this.net?.canSwitchSquadron === true,
          fullscreen: fullscreenState(),
          insetLeft: this.insets.left,
        });
    this.touchView.draw(this.touch, this.touchButtonRects, this.dpr());
  }

  private readInput(): InputSnapshot {
    const pointer = this.input.activePointer;
    const aim =
      this.crosshair === undefined
        ? (pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2)
        : this.cameras.main.getWorldPoint(this.crosshair.x, this.crosshair.y);
    if (this.touchOn && !this.screenOpen) {
      return this.readTouch();
    }
    if (this.screenOpen) {
      // The ship holds still under the screen or the map, still facing where it was (#78 and #100).
      const { x, y, angle } = this.sim.ship;

      return {
        up: false,
        down: false,
        left: false,
        right: false,
        pointerX: x + Math.cos(angle),
        pointerY: y + Math.sin(angle),
        fire: false,
      };
    }

    return {
      up: this.moveKeys.up.isDown,
      down: this.moveKeys.down.isDown,
      left: this.moveKeys.left.isDown,
      right: this.moveKeys.right.isDown,
      pointerX: aim.x,
      pointerY: aim.y,
      // Firefox on Linux can report no button on every move while it is held (#445).
      fire: pointer.primaryDown && !this.switchPressed,
    };
  }

  private drawShip(events: FrameEvents): void {
    const { ship, previous, alpha } = this.sim;
    this.ship.place(previous.x + (ship.x - previous.x) * alpha, previous.y + (ship.y - previous.y) * alpha, ship.angle);
    this.ship.setThrusting(ship.thrusting);
    this.ship.setDamage(ship.damage);
    this.ship.setShield(ship.shield);
    this.ship.setDown(this.sim.downed, ship.revive, textResolution(this.cameras.main.zoom));
    this.animateWeapon(events);
  }

  /** While the ship is down: how to get back, respawning once it may (#47). */
  private updateDownPanel(): void {
    if (!this.sim.downed) {
      this.downPanel.setVisible(false);
      this.downPanelHint.setVisible(false);
      // Revived under the reopened join screen: moving is for the downed only.
      if (this.squadronScreen.reopened) {
        this.squadronScreen.hide();
      }

      return;
    }
    const state = {
      canRespawn: this.sim.canRespawn,
      wait: RESPAWN_DELAY - this.sim.ship.downFor,
      beside: this.net?.nearestSquadmate()?.name,
      charges: this.net?.respawnCharges ?? 0,
      touch: this.touchOn,
      squadron: this.net?.canSwitchSquadron === true,
    };
    const text = downPanelText(state);
    const hint = downPanelHint(state) ?? '';
    if (this.downPanel.text !== text || this.downPanelHint.text !== hint) {
      this.downPanel.setText(text);
      this.downPanelHint.setText(hint);
      this.layoutDownPanel();
    }
    this.downPanel.setVisible(true);
    this.downPanelHint.setVisible(hint !== '');
  }

  /** Puts the gray line just under the down panel, the two as wide as the wider and padded as one box. */
  private layoutDownPanel(): void {
    const x = DOWN_PANEL_PADDING_X * this.dpr();
    const y = DOWN_PANEL_PADDING_Y * this.dpr();
    const hinted = this.downPanelHint.text !== '';
    const panel = this.downPanel.setFixedSize(0, 0).setPadding(x, y, x, hinted ? 0 : y);
    const hint = this.downPanelHint.setFixedSize(0, 0).setPadding(x, 0, x, y);
    if (!hinted) {
      return;
    }
    const width = Math.max(panel.width, hint.width);
    panel.setFixedSize(width, 0);
    hint.setFixedSize(width, 0).setPosition(panel.x, panel.y + panel.height);
  }

  /** Respawns at home, or beside the nearest squadmate that is up, once the ship may. */
  private respawn(beside: boolean): void {
    if (!beside) {
      if (this.sim.respawn(0, HOME_SPAWN_Y)) {
        this.respawned = true;
      }

      return;
    }
    const mate = this.net?.nearestSquadmate();
    if (mate === undefined || this.net === undefined || this.net.respawnCharges <= 0) {
      return;
    }
    if (this.sim.respawn(mate.x + RESPAWN_SPACING, mate.y)) {
      this.respawned = true;
      this.net.respawnedBeside();
    }
  }

  /** Counts the ship coming back up without a respawn: a friend revived it. */
  private countRevive(): void {
    const down = this.sim.downed;
    if (this.wasDown && !down && !this.respawned) {
      this.revives++;
    }
    this.wasDown = down;
    this.respawned = false;
  }

  private animateWeapon(events: FrameEvents): void {
    const now = this.time.now / 1000;
    const stats = WEAPON_STATS[this.sim.ship.loadout.weapon];
    const own = events.shots;
    if (events.charges.length > 0) {
      this.weaponFrames.charge(now, stats.charge);
    }
    if (stats.alternate) {
      for (const shot of own) {
        this.weaponFrames.release(now, shot.muzzle, stats.muzzles.length);
      }
    } else if (own.length > 0) {
      this.weaponFrames.release(now, 0, 1);
    }
    this.ship.weapon.setFrame(this.weaponFrames.frame(now));
  }

  /** Our own big space gun balls that ran out burst into their star, as on every screen (#72). */
  private burstExpired(events: FrameEvents): void {
    for (const e of events.expired) {
      if (e.faction === 'own' && e.kind === 'bigSpaceGun') {
        this.sim.burst(e.kind, 'own', e.x, e.y, e.shotId, this.net?.playerId ?? '');
      }
    }
  }

  private drawProjectiles(): void {
    this.sim.projectiles.items.forEach((p, i) => {
      const sprite = this.projectileSprites[i];
      if (sprite === undefined) {
        return;
      }
      sprite.setVisible(p.active);
      if (!p.active) {
        return;
      }
      sprite.setPosition(p.x, p.y).setRotation(p.angle + SPRITE_FACING);
      if (p.kind === 'shard') {
        // A burst's shard: the auto cannon's shot, recolored gold (#72).
        sprite.play(keys.projectile('autoCannon'), true).setTint(SHARD_TINT).setScale(1);
      } else if (isWeapon(p.kind)) {
        sprite.play(keys.projectile(p.kind), true).clearTint().setScale(1);
      } else if (this.effects) {
        // Its glow baked in at twice the art's size (#143).
        sprite.play(keys.enemyBulletGlow(p.kind), true).clearTint().setScale(BAKED_GLOW_SCALE);
      } else {
        sprite.play(keys.enemyBullet(p.kind), true).clearTint().setScale(1);
      }
      // Pooled sprites carry every faction in turn: move each to its layer.
      const layer = p.faction === 'enemy' ? this.enemyFire : this.world;
      if (sprite.displayList !== layer) {
        sprite.displayList.remove(sprite);
        layer.add(sprite);
      }
    });
  }

  private playEffects(events: FrameEvents): void {
    this.shotsFired += events.shots.length;
    if (!this.effects) {
      return;
    }
    for (const shot of events.shots) {
      this.muzzleFlash.explode(3, shot.x, shot.y);
    }
    for (const p of events.expired) {
      this.puff.explode(4, p.x, p.y);
    }
  }

  /** Sparks where shots land, a hull flash when an enemy bullet hits us, and a shake when a boss falls near us (#355). */
  private showHits(net: NetFrame): void {
    for (const hit of net.enemyHits) {
      this.puff.explode(HIT_SPARKS, hit.x, hit.y);
    }
    for (const hit of net.hitsOnMe) {
      this.puff.explode(HIT_SPARKS, hit.x, hit.y);
    }
    if (this.effects && net.bossFalls > 0) {
      this.cameras.main.shake(BOSS_FALL_SHAKE_MS, BOSS_FALL_SHAKE_INTENSITY);
      this.debug.shakes++;
    }
  }

  /** Scrolls each layer at its parallax factor and tints it for the ship's ring; TileSprites cannot play animations, so frames step here. */
  private scrollBackgrounds(time: number, deltaMs: number): void {
    const camera = this.cameras.main;
    const frame = Math.floor((time / 1000) * LAYER_FPS) % LAYER_FRAMES;
    const frameChanged = frame !== this.backgroundFrame;
    this.backgroundFrame = frame;
    const tint = fadeColor(this.backgroundTint, ringTint(this.sim.ship.x, this.sim.ship.y), deltaMs / RING_TINT_FADE_MS);
    const tintChanged = tint !== this.backgroundTint;
    this.backgroundTint = tint;
    for (const { sprite, factor, pieces } of this.backgrounds) {
      sprite.setTilePosition(camera.scrollX * factor, camera.scrollY * factor);
      if (frameChanged && pieces !== undefined) {
        drawLayer(pieces.texture, pieces.sheet, pieces.layout, frame);
      } else if (frameChanged) {
        sprite.setFrame(frame);
      }
      if (tintChanged) {
        sprite.setTint(tint);
      }
    }
  }

  /** Times the GPU's work for each frame, where the browser can (#143). */
  private timeGpu(): void {
    const renderer = this.renderer;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
      return;
    }
    const timer = new GpuTimer(renderer.gl);
    if (!timer.available) {
      return;
    }
    this.gpuTimer = timer;
    renderer.on(Phaser.Renderer.Events.PRE_RENDER, () => {
      timer.begin();
    });
    renderer.on(Phaser.Renderer.Events.POST_RENDER, () => {
      timer.end();
    });
  }

  /** Turns the bloom and the vignette on or off: F, or `?effects=0` for a device without a keyboard. The bloom stays off where it draws the world black. */
  private setEffects(on: boolean): void {
    this.effects = on;
    if (this.bloom !== undefined) {
      this.bloom.active = on && !this.bloomBroken;
    }
    this.vignette.setVisible(on);
    this.updateHud();
  }

  /**
   * Turns the bloom off for good in this browser if it draws the world black,
   * as Phaser's parallel filters do on some phones' GPUs (a PowerVR D-Series,
   * #180): a moment after the start, if every sample across the middle of the
   * screen is pure black, which the world's background never is.
   */
  private checkBloom(): void {
    const renderer = this.renderer;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) || this.bloom === undefined) {
      return;
    }
    if (loadBloomBroken()) {
      this.bloomBroken = true;
      this.bloom.active = false;

      return;
    }
    let frames = 0;
    const check = (): void => {
      frames++;
      if (frames < BLOOM_CHECK_FRAME || this.bloom?.active !== true) {
        return;
      }
      renderer.off(Phaser.Renderer.Events.POST_RENDER, check);
      const gl = renderer.gl;
      // The screen's own buffer, whatever Phaser has bound, put back after.
      const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const samples = blankSamples(gl.drawingBufferWidth, gl.drawingBufferHeight).map(({ x, y }) => {
        const pixel = new Uint8Array(4);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

        return pixel;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      if (allBlack(samples)) {
        this.bloomBroken = true;
        this.bloom.active = false;
        saveBloomBroken();
      }
    };
    renderer.on(Phaser.Renderer.Events.POST_RENDER, check);
  }

  /** Tells the stutter recorder a frame ended, and of a screen that opened or closed in it (#481). */
  private markFrame(): void {
    const now = performance.now();
    this.stutters.frame(now - this.lastFrameAt, now);
    this.judgeQuality(now - this.lastFrameAt, now);
    this.lastFrameAt = now;
    const screen = this.openScreen();
    if (screen !== this.markedScreen) {
      this.markedScreen = screen;
      this.stutters.mark(`screen ${screen === '' ? 'closed' : screen}`);
    }
  }

  /** The screen in front, '' for none. */
  private openScreen(): string {
    if (this.settingsScreen.open) {
      return 'settings';
    }
    if (this.maps.open) {
      return 'map';
    }
    if (this.introScreen.open) {
      return 'intro';
    }
    if (this.victoryScreen.open) {
      return 'victory';
    }
    if (this.squadronScreen.open) {
      return 'squadrons';
    }
    if (this.elsewhereScreen.open) {
      return 'elsewhere';
    }

    return this.sim.downed ? 'down' : '';
  }

  /** Copies the debug report (#481), for F9 or the settings' button; whether it worked. */
  private copyReport(): Promise<boolean> {
    const text = formatReport(this.stutters.report(this.reportContext(), performance.now()));
    this.debug.debugReport = text;

    return copyText(text, navigator.clipboard);
  }

  /** The device and the settings, for the debug report (#481, decision 3). */
  private reportContext(): ReportContext {
    const renderer = this.renderer;
    const counts = this.net?.counts;

    return {
      browser: navigator.userAgent,
      dpr: window.devicePixelRatio,
      canvas: `${String(this.game.canvas.width)}x${String(this.game.canvas.height)}`,
      window: `${String(window.innerWidth)}x${String(window.innerHeight)}`,
      renderer: renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? rendererName(renderer.gl) : CANVAS_RENDERER,
      resolution: optionRows(this.options()).find((row) => row.id === 'resolution')?.value ?? '',
      pixelPerfect: this.displaySettings.pixelPerfect,
      effects: this.effects,
      fpsCap: this.displaySettings.fpsCap,
      touch: this.touchOn,
      online: this.net?.status === 'online',
      others: counts?.others ?? 0,
      enemies: counts?.enemies ?? 0,
    };
  }

  /** The HUD's frame rate: frames a second, the worst frame of the last second, and the GPU's time where known. */
  private fpsLine(): string {
    const gpu = this.gpuTimer?.last;

    return `${String(Math.round(this.game.loop.actualFps))} fps (worst ${this.frameTimes.worst.toFixed(1)} ms${gpu === undefined ? '' : `, gpu ${gpu.toFixed(1)} ms`})`;
  }

  private updateHud(): void {
    this.hud.setText([
      // The hint is about keys, so a tablet goes without it (#180, decision 6).
      ...(this.touchOn ? [] : [KEY_HINT]),
      ...(this.showFps ? [this.fpsLine()] : []),
      ...(this.diagnostics?.lines() ?? []),
      ...(this.diagnostics !== undefined && this.net?.status === 'online' ? [delayLine(this.net.delayTicks, this.net.targetDelayTicks)] : []),
    ]);
    this.layoutHud();
    this.updateHudView();
  }

  private layoutHud(): void {
    const dpr = this.dpr();
    this.hud.setPosition(this.scale.width - HUD_MARGIN_PX * dpr, this.scale.height - HUD_MARGIN_PX * dpr);
    this.layoutVersionLabel();
  }

  /**
   * Puts the build on the key hint's line, left of it, wherever F3's lines
   * push the hint (#442, decision 5). On touch, with no hint, it sits in the
   * corner, inside a phone's safe area, and above any lines the HUD shows there.
   */
  private layoutVersionLabel(): void {
    const label = this.versionLabel;
    if (label === undefined) {
      return;
    }
    const hud = this.hud;
    const top = hud.text === '' ? hud.y : hud.y - hud.displayHeight;
    if (this.keyHintMeasure === undefined) {
      label.setOrigin(1, 1).setPosition(hud.x - this.insets.right, Math.min(top, hud.y - this.insets.bottom));

      return;
    }
    label.setOrigin(1, 0).setPosition(hud.x - this.keyHintMeasure.width - VERSION_LABEL_GAP_PX * this.dpr(), top);
  }

  /** Draws the gauge, the panel, the squadmates' cards under the panel and the toasts (#91). */
  private updateHudView(): void {
    const { ship } = this.sim;
    const { loadout } = ship;
    const net = this.net;
    const online = net?.status === 'online';
    const owned = this.ownedUnlocks;
    const unlocks = this.net?.unlocks ?? defaultUnlocks();
    const view = (part: PartId, tier: number): PartView => ({ part, file: pickupFile(part), name: partLabel(part, tier), color: tierCss(tier), hint: PART_HINTS[part] });
    const slot = (kind: SlotKind, key: string, parts: readonly PartId[], part: PartId, tier: number): GaugeSlot => ({
      ...view(part, tier),
      kind,
      key,
      options: ownedParts(parts, owned).map((p) => view(p, unlocks.get(p) ?? 0)),
    });
    const info = net?.squadronInfo;
    const here = sectorName(ship.x, ship.y);
    const report = this.reportToast !== undefined && performance.now() < this.reportToast.until ? this.reportToast.text : undefined;
    const toasts = [connectionToast(net?.status), net?.noticeText, report].filter((t): t is string => t !== undefined);
    const rejoin = rejoinPips(net?.respawnCharges ?? 0, online);
    this.hudView.update({
      slots: [
        slot('weapon', '1', WEAPONS, loadout.weapon, loadout.weaponTier),
        slot('engine', '2', ENGINES, loadout.engine, loadout.engineTier),
        slot('shield', '3', SHIELDS, loadout.shield, loadout.shieldTier),
      ],
      hull: hullPips(ship.damage),
      shield: shieldPips(ship.shield, SHIELD_STATS[loadout.shield].strength),
      column: rejoin === undefined || net === undefined ? undefined : { rejoin, kills: net.seasonKills },
      rows: panelRows({
        squadron: info?.name,
        sector: here === undefined ? undefined : { name: here, state: sectorState(here, online ? net.clearedSectors : undefined, net?.frontier) },
        mission: net?.mission,
        attack: net?.attackSector,
        event: net?.eventLine(performance.now()) ?? '',
      }),
      toasts,
      players: net?.vitals ?? [],
      squadron: net?.squadron ?? '',
      joined: info?.members.map((m) => m.playerId) ?? [],
      callout: this.calloutSlot,
    });
  }

  /** The state window.voidmarch shows, brought up to date. */
  private debugState(): DebugState {
    const { ship, projectiles } = this.sim;
    this.debug.ship.x = ship.x;
    this.debug.ship.y = ship.y;
    this.debug.ship.angle = ship.angle;
    this.debug.ship.thrusting = ship.thrusting;
    this.debug.damage = damageState(ship.damage);
    this.debug.shield = ship.shield;
    this.debug.shieldShown = this.ship.shieldShown;
    this.debug.rotationSnap = ship.rotationSnap;
    this.debug.controlMode = this.sim.controlMode;
    this.debug.effects = this.effects;
    this.debug.fpsCap = this.game.loop.hasFpsLimit;
    this.debug.cssPixels = this.drawn === 'low';
    this.debug.resolution = this.displaySettings.resolution;
    this.debug.autoLow = this.drawn === 'autoLow' && this.autoLowShown();
    this.debug.autoSteps = this.autoSteps;
    this.debug.autoQuality = {
      fps: this.autoQuality.fps,
      displayFps: this.displayRate.fps,
      cpuMs: this.autoQuality.cpuMs,
      full: this.autoQuality.full,
      pending: this.autoQuality.waiting !== undefined,
    };
    this.debug.pixelPerfect = this.displaySettings.pixelPerfect;
    this.debug.enemyFireGlow = this.effects;
    this.debug.hud = { panel: this.hudView.rowTexts, toasts: this.hudView.toastTexts, cards: this.hudView.cardIds };
    const distance = nearestSide(this.closedSides, this.sim.ship);
    this.debug.field = { distance: Number.isFinite(distance) ? distance : null, zaps: this.fieldZaps, dots: this.fieldGlow.drawn };
    this.debug.projectiles = projectiles.activeCount;
    this.debug.unlocks = Object.fromEntries(this.net?.unlocks ?? []);
    this.debug.pickups = this.pickups.items.map(({ id, part, x, y, dropped }) => ({ id, part, x, y, owner: dropped?.owner ?? '' }));
    this.debug.droppedParts = this.pickups.droppedItems;
    this.debug.ownShards = projectiles.items.filter((p) => p.active && p.faction === 'own' && p.kind === 'shard').length;
    this.debug.shotsFired = this.shotsFired;
    this.debug.simTicks = this.sim.ticks;
    const { worldView, zoom } = this.cameras.main;
    this.debug.zoom = zoom;
    this.debug.view = { x: worldView.x, y: worldView.y, width: worldView.width, height: worldView.height };
    this.debug.versionLabel = this.versionLabel === undefined ? undefined : { text: this.versionLabel.text, box: canvasBox(this.versionLabel) };
    this.debug.hudText = canvasBox(this.hud);
    this.debug.shipOnCanvas = { x: (this.ship.root.x - worldView.x) * zoom, y: (this.ship.root.y - worldView.y) * zoom };
    this.debug.fps = this.game.loop.actualFps;
    this.debug.frameMs = { average: this.frameTimes.average, worst: this.frameTimes.worst };
    this.debug.gameMs = this.gameMs;
    this.debug.stutters = this.stutters.events;
    this.debug.gpuMs = this.gpuTimer?.last;
    this.debug.weaponFrame = Number(this.ship.weapon.frame.name);
    this.debug.audio.sound = this.audioSettings.sound;
    this.debug.audio.music = this.audioSettings.music;
    this.debug.audio.locked = this.sound.locked;
    this.debug.audio.musicPlace = this.audio.musicPlace;
    this.debug.audio.playingMusic = this.audio.playingMusic;
    this.debug.audio.musicVolume = this.audio.musicVolume;
    this.debug.audio.engineVolume = this.audio.engineLevel;
    this.debug.audio.effectsPlayed = this.audio.effects.played;
    this.debug.audio.lastShotVolume = this.audio.effects.lastShotVolume;
    this.debug.audio.fadingMusic = this.audio.fadingMusic;
    this.debug.audio.backend = this.audio.backend;
    this.debug.net.status = this.net?.status ?? 'offline';
    this.debug.net.playerId = this.net?.playerId;
    this.debug.net.others = this.net?.others ?? [];
    this.debug.net.delayTicks = this.net?.delayTicks ?? 0;
    this.debug.net.targetDelayTicks = this.net?.targetDelayTicks ?? 0;
    this.debug.net.welcomes = this.net?.welcomes ?? 0;
    this.debug.enemies = this.net?.enemyList ?? [];
    this.debug.enemiesGone = this.net?.enemiesGone ?? [];
    this.debug.enemiesDestroyed = this.net?.enemiesDestroyed ?? 0;
    this.debug.lastEnemyDestroyed = this.net?.lastEnemyDestroyed;
    this.debug.hitsTaken = this.net?.hitsTaken ?? 0;
    this.debug.rams = this.net?.rams ?? 0;
    this.debug.downed = this.sim.downed;
    this.debug.revive = ship.revive;
    this.debug.canRespawn = this.sim.canRespawn;
    this.debug.downLabel = this.ship.downText;
    this.debug.reviveBar = this.ship.reviveShown;
    this.debug.revives = this.revives;
    this.debug.downPanel = this.downPanel.visible
      ? [this.downPanel.text, ...(this.downPanelHint.visible ? [this.downPanelHint.text] : [])].join('\n')
      : undefined;
    this.debug.respawnCharges = this.net?.respawnCharges ?? 0;
    this.debug.notice = this.net?.noticeText;
    this.debug.notices = this.net?.notices ?? this.debug.notices;
    this.debug.squadron = this.net?.squadron ?? '';
    this.debug.squadronScreen = this.squadronScreen.open;
    this.debug.victoryScreen = this.victoryScreen.open;
    this.debug.settingsScreen = this.settingsScreen.open;
    this.debug.pointerLocked = this.pointerLocked;
    this.debug.fullscreen = fullscreenState();
    this.debug.crosshair = this.crosshair === undefined ? undefined : { ...this.crosshair };
    this.debug.introScreen = this.introScreen.open;
    this.debug.hint = this.hintView.text;
    this.debug.hintsShown = [...this.hintView.history];
    this.debug.captain = this.captainBox.current;
    this.debug.captainLines = [...this.captainBox.history];
    this.debug.captainSyllables = this.captainSyllables;
    this.debug.bannersShown = [...this.bannersShown];
    this.debug.standings = { join: this.standingsJoin.rows, down: this.standingsDown.rows };
    this.debug.touchButtons = this.touchButtonRects.map((b) => b.button);
    this.debug.touchSticks = this.touch.sticks().map((s) => s.role);
    this.debug.touchFiring = this.touch.firing;
    this.debug.mapOpen = this.maps.open;
    this.debug.openRings = this.net?.frontier.openRings ?? 0;
    this.debug.openedSectors = [...(this.net?.frontier.opened ?? [])];
    this.debug.mapLayout = { ...this.maps.layout };
    this.debug.boss = this.bossBar.current;
    this.debug.mission = this.net?.mission;
    const toCss = window.innerWidth / Math.max(1, this.scale.width);
    this.debug.edgeArrows = [this.missionLabel, this.attackLabel, this.helpLabel].filter((label) => label.visible).map((label) => label.text);
    this.debug.edgeArrowBoxes = [this.missionLabel, this.attackLabel, this.helpLabel].flatMap((label) => {
      const box = this.edgeArrowBoxes.get(label);

      return label.visible && box !== undefined ? [{ text: label.text, box: { ...box } }] : [];
    });
    this.debug.hudBoxes = this.hudBoxes().map(({ x, y, width, height }) => ({ x, y, width, height }));
    this.debug.missionArrowTip = this.missionArrowTip === undefined ? undefined : { x: this.missionArrowTip.x * toCss, y: this.missionArrowTip.y * toCss };
    this.debug.lastClear = this.net?.lastClear;
    this.debug.clearedSectors = this.net?.status === 'online' ? [...this.net.clearedSectors].sort() : [];
    this.debug.worldEvent = this.net?.worldEvent === undefined ? undefined : this.net.eventLine(performance.now());
    this.debug.missionBanner = this.announcement.text;
    this.debug.missionBannerFont = this.announcement.font;
    this.debug.sector = sectorLine(this.sim.ship.x, this.sim.ship.y, this.net?.status === 'online' ? this.net.clearedSectors : undefined, this.net?.frontier);
    this.debug.derelicts = this.net?.derelictList ?? [];
    this.debug.rescues = this.net?.rescues ?? 0;
    this.debug.teleports = this.net?.teleports ?? 0;
    this.debug.departing = this.net?.departingCount ?? 0;

    return this.debug;
  }
}

/** A loadout as one string, to see when it changed. */
const loadoutKey = (l: Loadout): string =>
  `${l.weapon}:${l.engine}:${l.shield}:${String(l.weaponTier)}${String(l.engineTier)}${String(l.shieldTier)}`;
