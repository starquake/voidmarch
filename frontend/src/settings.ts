import type { AutoStep, AutoSteps } from './sim/autoquality.ts';
import type { HintsSaved } from './sim/hints.ts';
import { CONTROL_MODES, type ControlMode } from './sim/input.ts';
import { snapVolume } from './sim/options.ts';
import { AUTO_MEMORY_MS } from './sim/tuning.ts';

const CONTROL_MODE_KEY = 'voidmarch.controlMode';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Returns the storage, or undefined where the browser denies access. */
function browserStorage(): Store | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The saved control mode, or screen-relative when none is saved or storage is unavailable (#104). */
export function loadControlMode(store: Store | undefined = browserStorage()): ControlMode {
  try {
    const saved = store?.getItem(CONTROL_MODE_KEY);

    return CONTROL_MODES.find((mode) => mode === saved) ?? 'screen';
  } catch {
    return 'screen';
  }
}

/** Remembers the control mode in this browser; a denied write is ignored. */
export function saveControlMode(mode: ControlMode, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(CONTROL_MODE_KEY, mode);
  } catch {
    // Private windows can refuse storage; the mode then lasts for this visit.
  }
}

const AUDIO_KEY = 'voidmarch.audio';

/** Sound preferences (#437): the volume of the sound effects and of the music, each in percent, 0 for off. */
export interface AudioSettings {
  sound: number;
  music: number;
}

const DEFAULT_AUDIO: Readonly<AudioSettings> = { sound: 100, music: 100 };

/** A saved volume, from the old on/off switch as 100 or 0 when it's a boolean, or undefined when it's neither. */
function savedVolume(volume: unknown, on: boolean | undefined): number | undefined {
  if (typeof volume === 'number' && Number.isFinite(volume)) {
    return snapVolume(volume);
  }

  return on === undefined ? undefined : on ? 100 : 0;
}

/**
 * The saved sound preferences, or both at 100% when none are saved. An old
 * save's on is 100% and its off is off; its sound off silenced the music
 * too, so that loads the music as off.
 */
export function loadAudioSettings(store: Store | undefined = browserStorage()): AudioSettings {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(AUDIO_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_AUDIO };
    }
    const saved = parsed as Partial<Record<'sound' | 'muted' | 'music', unknown>>;
    const muted = typeof saved.muted === 'boolean' ? saved.muted : undefined;
    const music = typeof saved.music === 'boolean' ? saved.music : undefined;

    return {
      sound: savedVolume(saved.sound, muted === undefined ? undefined : !muted) ?? DEFAULT_AUDIO.sound,
      music: savedVolume(saved.music, muted === true ? false : music) ?? DEFAULT_AUDIO.music,
    };
  } catch {
    return { ...DEFAULT_AUDIO };
  }
}

/** Remembers the sound preferences in this browser; a denied write is ignored. */
export function saveAudioSettings(settings: AudioSettings, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage; the settings then last for this visit.
  }
}

const DISPLAY_KEY = 'voidmarch.display';

/** The Resolution setting: Auto, which can lower it when the game is slow (#601), or the player's pick. */
export type ResolutionSetting = 'auto' | 'full' | 'low';

const RESOLUTION_SETTINGS: readonly ResolutionSetting[] = ['auto', 'full', 'low'];

/**
 * Display preferences (#143): the frame rate capped at 60, the resolution,
 * the mouse kept in the window (#408), and a whole-number zoom that keeps
 * art pixels even (#475).
 */
export interface DisplaySettings {
  fpsCap: boolean;
  resolution: ResolutionSetting;
  pointerLock: boolean;
  pixelPerfect: boolean;
}

const DEFAULT_DISPLAY: Readonly<DisplaySettings> = { fpsCap: false, resolution: 'auto', pointerLock: true, pixelPerfect: true };

/**
 * The saved display preferences, or the display's own rate at Auto's
 * resolution and pixel-perfect when none are saved. A save from before Auto
 * has `cssPixels`: its low stays low, and its full becomes Auto (#601,
 * decision 15).
 */
export function loadDisplaySettings(store: Store | undefined = browserStorage()): DisplaySettings {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(DISPLAY_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_DISPLAY };
    }
    const saved = parsed as Partial<Record<keyof DisplaySettings | 'cssPixels', unknown>>;

    return {
      fpsCap: typeof saved.fpsCap === 'boolean' ? saved.fpsCap : DEFAULT_DISPLAY.fpsCap,
      resolution: RESOLUTION_SETTINGS.find((r) => r === saved.resolution) ?? (saved.cssPixels === true ? 'low' : DEFAULT_DISPLAY.resolution),
      pointerLock: typeof saved.pointerLock === 'boolean' ? saved.pointerLock : DEFAULT_DISPLAY.pointerLock,
      pixelPerfect: typeof saved.pixelPerfect === 'boolean' ? saved.pixelPerfect : DEFAULT_DISPLAY.pixelPerfect,
    };
  } catch {
    return { ...DEFAULT_DISPLAY };
  }
}

/** Remembers the display preferences in this browser; a denied write is ignored. */
export function saveDisplaySettings(settings: DisplaySettings, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(DISPLAY_KEY, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage; the settings then last for this visit.
  }
}

const VIEW_KEY = 'voidmarch.view';

/**
 * How the ship turns and whether effects show (#145): remembered like the
 * rest since the settings screen. Effects stay undefined until the player
 * picks them, so the renderer decides their default (#234).
 */
export interface ViewSettings {
  snapRotation: boolean;
  effects: boolean | undefined;
}

const DEFAULT_VIEW: Readonly<ViewSettings> = { snapRotation: false, effects: undefined };

/** The saved view preferences, or free rotation with effects unpicked when none are saved. */
export function loadViewSettings(store: Store | undefined = browserStorage()): ViewSettings {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(VIEW_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_VIEW };
    }
    const saved = parsed as Partial<Record<keyof ViewSettings, unknown>>;

    return {
      snapRotation: typeof saved.snapRotation === 'boolean' ? saved.snapRotation : DEFAULT_VIEW.snapRotation,
      effects: typeof saved.effects === 'boolean' ? saved.effects : DEFAULT_VIEW.effects,
    };
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

/** Remembers the view preferences in this browser; a denied write is ignored. */
export function saveViewSettings(settings: ViewSettings, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(VIEW_KEY, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage; the settings then last for this visit.
  }
}

const AUTO_KEY = 'voidmarch.autoQuality';

/** The steps Auto took in this browser (#601, decision 11): when it took each, in ms since 1970, and on which graphics card. */
interface AutoMemory {
  renderer: string;
  resolution?: number;
  effects?: number;
}

/** What is saved of Auto's steps, or undefined when nothing or something damaged is. */
function loadAutoMemory(store: Store | undefined): AutoMemory | undefined {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(AUTO_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null || !('renderer' in parsed) || typeof parsed.renderer !== 'string') {
      return undefined;
    }
    const saved = parsed as Partial<Record<AutoStep, unknown>>;
    const memory: AutoMemory = { renderer: parsed.renderer };
    for (const step of ['resolution', 'effects'] as const) {
      const at = saved[step];
      if (typeof at === 'number' && Number.isFinite(at)) {
        memory[step] = at;
      }
    }

    return memory;
  } catch {
    return undefined;
  }
}

/** Remembers memory, or forgets it all when it holds no step; a denied write is ignored. */
function saveAutoMemory(memory: AutoMemory, store: Store | undefined): void {
  try {
    if (memory.resolution === undefined && memory.effects === undefined) {
      store?.removeItem(AUTO_KEY);
    } else {
      store?.setItem(AUTO_KEY, JSON.stringify(memory));
    }
  } catch {
    // Private windows can refuse storage; Auto then judges again next visit.
  }
}

/**
 * The steps Auto took in this browser at most 7 days before now, on the
 * graphics card renderer names (#601, decision 11). Before the card is
 * known (at boot, undefined) any card's count.
 */
export function loadAutoSteps(now: number, renderer: string | undefined, store: Store | undefined = browserStorage()): AutoSteps {
  const memory = loadAutoMemory(store);
  const fresh = (at: number | undefined): boolean => at !== undefined && now - at < AUTO_MEMORY_MS;
  if (memory === undefined || (renderer !== undefined && memory.renderer !== renderer)) {
    return { resolution: false, effects: false };
  }

  return { resolution: fresh(memory.resolution), effects: fresh(memory.effects) };
}

/** Remembers that Auto took step at now on the graphics card renderer names; steps saved on another card are forgotten. */
export function saveAutoStep(step: AutoStep, now: number, renderer: string, store: Store | undefined = browserStorage()): void {
  const memory = loadAutoMemory(store);
  saveAutoMemory({ ...(memory?.renderer === renderer ? memory : { renderer }), [step]: now }, store);
}

/** Forgets step, as when the player picks Auto again (#601, decision 11). */
export function forgetAutoStep(step: AutoStep, store: Store | undefined = browserStorage()): void {
  const memory = loadAutoMemory(store);
  if (memory !== undefined) {
    const { resolution, effects } = memory;
    saveAutoMemory(
      {
        renderer: memory.renderer,
        ...(step === 'resolution' || resolution === undefined ? {} : { resolution }),
        ...(step === 'effects' || effects === undefined ? {} : { effects }),
      },
      store,
    );
  }
}

const TOKEN_KEY = 'voidmarch.token';

/** The player's token from registering, or undefined before the first visit. */
export function loadToken(store: Store | undefined = browserStorage()): string | undefined {
  try {
    return store?.getItem(TOKEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the player's token in this browser; a denied write is ignored. */
export function saveToken(token: string, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(TOKEN_KEY, token);
  } catch {
    // Private windows can refuse storage; the player then registers each visit.
  }
}

const OLD_TOKENS_KEY = 'voidmarch.oldTokens';

/** How many tokens this browser keeps set aside (#581); the server's players.MaxKnownTokens must match. */
export const MAX_OLD_TOKENS = 5;

/** The tokens set aside because a server didn't know them, newest first (#581). */
export function loadOldTokens(store: Store | undefined = browserStorage()): string[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(OLD_TOKENS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((token): token is string => typeof token === 'string').slice(0, MAX_OLD_TOKENS);
  } catch {
    return [];
  }
}

/**
 * Sets token aside after the server said it doesn't know it, rather than
 * forgetting it: a server started later with the right database knows it
 * again (#581). The saved token goes only if it is still this one, since
 * another tab may have saved a newer one.
 */
export function setTokenAside(token: string, store: Store | undefined = browserStorage()): void {
  saveOldTokens([token, ...loadOldTokens(store).filter((t) => t !== token)], store);
  try {
    if (store?.getItem(TOKEN_KEY) === token) {
      store.removeItem(TOKEN_KEY);
    }
  } catch {
    // Nothing to forget where storage is denied.
  }
}

/** Saves a set-aside token as the player's token again, once the server knows it. */
export function reuseOldToken(token: string, store: Store | undefined = browserStorage()): void {
  saveToken(token, store);
  saveOldTokens(
    loadOldTokens(store).filter((t) => t !== token),
    store,
  );
}

/** Remembers the set-aside tokens, the newest MAX_OLD_TOKENS; a denied write is ignored. */
function saveOldTokens(tokens: string[], store: Store | undefined): void {
  try {
    store?.setItem(OLD_TOKENS_KEY, JSON.stringify(tokens.slice(0, MAX_OLD_TOKENS)));
  } catch {
    // Private windows can refuse storage; the token is then lost, as before #581.
  }
}

const SQUADRON_KEY = 'voidmarch.squadron';

/** The squadron the player flew in last, to pick it again on the join screen. */
export function loadLastSquadron(store: Store | undefined = browserStorage()): string | undefined {
  try {
    return store?.getItem(SQUADRON_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the player's squadron in this browser; a denied write is ignored. */
export function saveLastSquadron(name: string, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(SQUADRON_KEY, name);
  } catch {
    // Private windows can refuse storage; the join screen then picks the first.
  }
}

const SEEN_SEASON_KEY = 'voidmarch.seasonSeen';

/** The won season whose victory screen this browser showed last (#156), or undefined. */
export function loadSeenSeason(store: Store | undefined = browserStorage()): string | undefined {
  try {
    return store?.getItem(SEEN_SEASON_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers that this browser showed season's victory screen; a denied write is ignored. */
export function saveSeenSeason(season: string, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(SEEN_SEASON_KEY, season);
  } catch {
    // Private windows can refuse storage; the screen then shows again next visit.
  }
}

const INTRO_SEEN_KEY = 'voidmarch.introSeen';

/** Whether this browser has closed the intro screen before (#193). */
export function loadIntroSeen(store: Store | undefined = browserStorage()): boolean {
  try {
    return store?.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that this browser closed the intro screen; a denied write is ignored. */
export function saveIntroSeen(store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Private windows can refuse storage; the screen then shows again next visit.
  }
}

// Numbered: a phone that found the bloom black before the small blend (#180) tries it again.
const BLOOM_BROKEN_KEY = 'voidmarch.bloomBroken.2';

/** Whether this browser found the bloom draws the world black (#180). */
export function loadBloomBroken(store: Store | undefined = browserStorage()): boolean {
  try {
    return store?.getItem(BLOOM_BROKEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that the bloom draws the world black here, so the next start goes without it; a denied write is ignored. */
export function saveBloomBroken(store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(BLOOM_BROKEN_KEY, '1');
  } catch {
    // Without storage the check runs again next time, after a moment of black.
  }
}

const HINTS_KEY = 'voidmarch.hints';

/** Whether the one-time hints are on, and the ones this browser saw (#410); on, with none seen, when nothing is saved. */
export function loadHints(store: Store | undefined = browserStorage()): HintsSaved<string> {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(HINTS_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) {
      return { on: true, seen: [] };
    }
    const saved = parsed as Partial<Record<keyof HintsSaved, unknown>>;
    const seen: unknown[] = Array.isArray(saved.seen) ? saved.seen : [];

    return {
      on: typeof saved.on === 'boolean' ? saved.on : true,
      seen: seen.filter((id): id is string => typeof id === 'string'),
    };
  } catch {
    return { on: true, seen: [] };
  }
}

/** Remembers the hints' switch and the ones seen in this browser; a denied write is ignored. */
export function saveHints(hints: HintsSaved, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(HINTS_KEY, JSON.stringify(hints));
  } catch {
    // Private windows can refuse storage; the hints then show again next visit.
  }
}

const TAUNTS_KEY = 'voidmarch.taunts';

/** Whether the boss captains talk (#417); on when nothing is saved. */
export function loadTaunts(store: Store | undefined = browserStorage()): boolean {
  try {
    return store?.getItem(TAUNTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Remembers in this browser whether the boss captains talk; a denied write is ignored. */
export function saveTaunts(on: boolean, store: Store | undefined = browserStorage()): void {
  try {
    store?.setItem(TAUNTS_KEY, on ? 'on' : 'off');
  } catch {
    // Private windows can refuse storage; the captains then talk again next visit.
  }
}
