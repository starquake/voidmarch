import Phaser from 'phaser';

import { drawnResolution, renderSize, type DrawnResolution, type RenderSize } from './display.ts';
import type { FrontDoor } from './frontdoor.ts';
import type { IntroScreen } from './introscreen.ts';
import { orDownload } from './net/download.ts';
import { EarlySocket, gameSocketUrl } from './net/early.ts';
import { versioned } from './net/static.ts';
import { readVersionLabel } from './net/versionlabel.ts';
import { FONTS } from './preload.ts';
import { BootScene } from './scenes/boot.ts';
import { SandboxScene } from './scenes/sandbox.ts';
import { loadAutoSteps, loadDisplaySettings } from './settings.ts';
import { loadSim } from './simwasm.ts';
import type { DisplayRate } from './sim/autoquality.ts';
import { RULES } from './sim/loading.ts';
import { FPS_CAP } from './sim/tuning.ts';

/** What the entry module (entry.ts) hands over once the game's code is in. */
export interface Handover {
  /** The screens before the game, already showing. */
  door: FrontDoor;
  intro: IntroScreen;
  /** Resolves with the player's token, or undefined to play alone, once past the name screen. */
  token: Promise<string | undefined>;
  /** The rules' module, downloading since the code came in; undefined if that failed. */
  rules: Promise<Uint8Array<ArrayBuffer> | undefined>;
  /** What the display shows by itself, measured since the page opened (#601). */
  displayRate: DisplayRate;
}

/**
 * Starts loading behind the screens the entry module shows (#227): the rules,
 * the fonts and the boot scene's files download while the player types a
 * name, and the game starts once all of them and the name are in.
 */
export function start({ door, intro, token, rules, displayRate }: Handover): void {
  // The rules run in WebAssembly (internal/sim); the game scene needs them from its construction.
  // Phaser draws a text into its canvas once, so the fonts have to be loaded before the first one (#170);
  // if one fails, its text falls back to sans-serif.
  const assets = Promise.all([
    loadSim(
      orDownload(rules, versioned(RULES.url), (bytes) => {
        door.receive(RULES.key, bytes);
      }),
    ).then(() => {
      door.loaded(RULES.key);
    }),
    ...FONTS.map(async (font) => {
      await document.fonts.load(`16px '${font.name}'`).catch(() => []);
      door.loaded(font.key);
    }),
  ]);
  // The build the bottom right names (#442), made at boot like every other text; without it the game plays on.
  let versionLabel: string | undefined;
  const version = readVersionLabel().then((label) => {
    versionLabel = label;
  });
  // The handshake overlaps the game's last work; waiting for the name keeps a first visit's socket from idling (#560).
  const early = new EarlySocket(
    Promise.all([door.downloaded, token]).then(([, t]) => t),
    () => new WebSocket(gameSocketUrl(window.location)),
  );
  const display = loadDisplaySettings();
  let sandbox: SandboxScene | undefined;
  const size = windowSize(undefined);
  const boot = new BootScene({
    loading: (key, fraction) => {
      door.advance(key, fraction);
    },
    loaded: (key) => {
      door.loaded(key);
    },
    go: Promise.all([assets, version, token]).then(([, , t]) => t),
    game: () =>
      (sandbox = new SandboxScene({
        intro,
        ready: () => {
          door.start();
        },
        early: () => early.take(),
        versionLabel,
        displayRate,
      })),
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#05030a',
    pixelArt: true,
    roundPixels: true,
    banner: false,
    // Sized in device pixels and shown at CSS size, so pixel art stays even
    // at any display scaling (see display.ts).
    scale: {
      mode: Phaser.Scale.NONE,
      width: size.width,
      height: size.height,
      zoom: size.zoom,
    },
    scene: [boot],
    // V caps it at 60 (#143); 0 follows the display. Phaser's smoothing would cap frames at 1/60 s around a focus change (#322).
    fps: { limit: display.fpsCap ? FPS_CAP : 0, smoothStep: false },
  });
  fitToWindow(game, () => sandbox?.drawn);
}

/** The canvas for the window, at the resolution the scene draws, or at boot the one the settings ask for. */
function windowSize(drawn: DrawnResolution | undefined): RenderSize {
  const display = loadDisplaySettings();
  // Before the scene is made, Auto's steps count on any graphics card; the scene checks the card.
  const resolution = drawn ?? drawnResolution(display.resolution, loadAutoSteps(Date.now(), undefined));

  return renderSize(window.innerWidth, window.innerHeight, window.devicePixelRatio, resolution, display.pixelPerfect);
}

/** Keeps the canvas matched to the window's device pixels, also across screens and when the Resolution setting changes. */
function fitToWindow(game: Phaser.Game, drawn: () => DrawnResolution | undefined): void {
  const fit = (): void => {
    const size = windowSize(drawn());
    game.scale.resize(size.width, size.height);
    // Zoom last: Phaser's resize leaves the canvas's CSS size stale at zoom 1, and setZoom sets it from the new size (#444).
    game.scale.setZoom(size.zoom);
  };
  window.addEventListener('resize', fit);
  // Firefox resizes before it lays out the fullscreen page, which left Phaser's clicks scaled by the old size (#408).
  const refit = (): void => {
    requestAnimationFrame(fit);
  };
  document.addEventListener('fullscreenchange', refit);
  document.addEventListener('webkitfullscreenchange', refit);

  // Moving to a screen with other scaling changes the ratio, not always the size.
  const watchRatio = (): void => {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        fit();
        watchRatio();
      },
      { once: true },
    );
  };
  watchRatio();
}
