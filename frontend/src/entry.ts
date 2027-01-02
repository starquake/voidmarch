import { CODE_BYTES, FILE_BYTES } from './bootsizes.gen.ts';
import { FrontDoor } from './frontdoor.ts';
import { IntroScreen } from './introscreen.ts';
import { askName, askRemembered } from './name.ts';
import { download } from './net/download.ts';
import { versioned } from './net/static.ts';
import { loadIntroSeen, saveIntroSeen, saveToken } from './settings.ts';
import { DisplayRate } from './sim/autoquality.ts';
import { LoadProgress, RULES, SOUND_TYPES, fileSizes } from './sim/loading.ts';
import { touchMode } from './sim/touch.ts';

/**
 * The page's first script (#227, decision 8). It carries no Phaser, so the
 * name screen or the loading strip shows as soon as it arrives, and the
 * game's code (main.ts) downloads behind them.
 */
function enter(): void {
  const displayRate = measureDisplayRate();
  const touch = touchMode((query) => window.matchMedia(query).matches, window.location.search);
  const intro = new IntroScreen();
  intro.onClose(() => {
    saveIntroSeen();
  });
  const door = new FrontDoor(intro, new LoadProgress(new Map(Object.entries(CODE_BYTES)), fileSizes(FILE_BYTES, canPlay)));
  const token = askToken().then((t) => {
    door.enter(!loadIntroSeen(), touch);

    return t;
  });
  let rules: Promise<Uint8Array<ArrayBuffer> | undefined> = Promise.resolve(undefined);
  void Promise.all(Object.keys(CODE_BYTES).map((url) => prefetch(url, door)))
    .then(async () => {
      // The rules' bytes keep the bar moving while the first images are on their way (decision 10).
      rules = download(versioned(RULES.url), (bytes) => {
        door.receive(RULES.key, bytes);
      }).catch(() => undefined);
      // Without their hashes the browser re-checks each module (no-cache): all at once, rather than main.js's imports after main.js.
      const imports = Object.keys(CODE_BYTES).filter((url) => !url.endsWith('/main.js'));
      const [game] = await Promise.all([import('./main.ts'), ...imports.map(async (url) => (await import(versioned(url))) as unknown)]);

      return game;
    })
    .then(({ start }) => {
      door.codeLoaded();
      start({ door, intro, token, rules, displayRate });
    });
}

/** Measures what the display shows by itself from the time the page opens, loading included (#601, decision 7). */
function measureDisplayRate(): DisplayRate {
  const rate = new DisplayRate();
  let last = performance.now();
  const frame = (now: number): void => {
    rate.frame(now - last, now);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return rate;
}

const audio = document.createElement('audio');

/** Whether the browser plays a sound format, asked as Phaser's loader asks it. */
function canPlay(format: string): boolean {
  const type = SOUND_TYPES[format];

  return type !== undefined && !['', 'no'].includes(audio.canPlayType(type));
}

/**
 * Downloads one of the game's modules, counting its bytes as they arrive
 * (decision 9), so that import() finds it in the browser's cache: url is its
 * /static/ path, fetched by its hashed URL (#470), which main.js's own
 * imports also resolve to through the page's import map. One that fails is
 * counted as done, and import() fetches it itself.
 */
async function prefetch(url: string, door: FrontDoor): Promise<void> {
  await download(versioned(url), (bytes) => {
    door.receive(url, bytes);
  }).catch(() => undefined);
  door.loaded(url);
}

/** The player's token: a remembered one, or one from the name screen; undefined to play alone. */
async function askToken(): Promise<string | undefined> {
  const remembered = await askRemembered();
  if (remembered === 'alone') {
    return undefined;
  }
  if (remembered.token !== undefined) {
    return remembered.token;
  }
  const token = await askName();
  if (token !== undefined) {
    saveToken(token);
  }

  return token;
}

enter();
