import Phaser from 'phaser';

import { LoopLevel, engineMix, nextVariant, randomVariant, shotDetune } from '../mix.ts';
import type { AudioSettings } from '../settings.ts';
import type { EngineId, WeaponId } from '../sim/loadout.ts';
import type { MusicPlace } from '../sim/music.ts';
import { MusicTracks } from '../sim/musictracks.ts';
import { isWeapon, type FrameEvents, type Ship } from '../simwasm.ts';
import { ENGINE_MIX_STEP, ENGINE_STATS, WEAPON_STATS } from '../sim/tuning.ts';
import {
  CHARGE_SOUNDS,
  ENEMY_EXPLOSION_SOUND,
  ENEMY_SHOT_SOUND,
  ENGINE_LOOPS,
  FIELD_ZAP_SOUNDS,
  EXPIRE_SOUNDS,
  MUSIC,
  PART_SWITCH_SOUND,
  SHIELD_SOUND,
  SHOT_SOUNDS,
  TELEPORT_SOUND,
  musicFiles,
  playableUrl,
} from '../sounds.ts';

type Sound = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

const SHOT_VOLUME = 0.35;
/** Other players' shots, relative to your own. */
const REMOTE_SHOT_VOLUME = 0.5;
const ENEMY_SHOT_VOLUME = 0.15;
/** Enemy shots sound a little lower, in cents. */
const ENEMY_SHOT_DETUNE = -300;
const CHARGE_VOLUME = 0.3;
/** Pitches the charge above the shield sound it shares a source with. */
const CHARGE_DETUNE = 300;
const EXPIRE_VOLUME = 0.3;
const UI_VOLUME = 0.3;
const TELEPORT_VOLUME = 0.3;
/** A raid's warning (#223): the teleport an octave down, in cents, played at these delays in seconds. */
const RAID_WARNING_VOLUME = 0.5;
const RAID_WARNING_DETUNE = -1200;
const RAID_WARNING_DELAYS = [0, 0.6] as const;
const MUSIC_VOLUME = 0.3;
/** How long one place's music takes to fade into the next's. */
const MUSIC_FADE_MS = 2000;

/** Plays the ship's sounds and the music, driven by the sim's frame events. */
export class ShipAudio {
  private engine: Sound | undefined;
  private engineId: EngineId | undefined;
  private engineVolume = new LoopLevel(ENGINE_MIX_STEP);
  private engineRate = new LoopLevel(ENGINE_MIX_STEP);
  /** The track playing or fading in, and those fading out. */
  private music: Sound | undefined;
  private readonly fading = new Set<Sound>();
  private place: MusicPlace = 'home';
  private awaitingUnlock = false;
  /** Whether the next track fades in: after a place change, not at the start or when the music is switched on. */
  private fadeInNext = false;
  private musicLoaded = false;
  /** Decodes only the place's track on Web Audio (#216); the other backends hold no decoded sound. */
  private readonly tracks: MusicTracks<AudioBuffer> | undefined;
  private shots = 0;
  private effectsPlayed = 0;
  private lastShotVolume = 0;
  private lastZap: string | undefined;
  private readonly scene: Phaser.Scene;
  private readonly settings: AudioSettings;

  constructor(scene: Phaser.Scene, settings: AudioSettings) {
    this.scene = scene;
    this.settings = settings;
    scene.sound.pauseOnBlur = true;
    if (scene.sound instanceof Phaser.Sound.WebAudioSoundManager) {
      this.tracks = this.downloadMusic(scene.sound);
    } else {
      this.tracks = undefined;
      this.loadMusic();
    }
    this.playMusic();
  }

  /** Whether every music file has downloaded. */
  get musicReady(): boolean {
    return this.musicLoaded;
  }

  /** Which sound backend Phaser picked for this browser. */
  get backend(): string {
    const sound = this.scene.sound;
    if (sound instanceof Phaser.Sound.WebAudioSoundManager) {
      return 'webaudio';
    }

    return sound instanceof Phaser.Sound.HTML5AudioSoundManager ? 'html5' : 'none';
  }

  /** The key of the playing track, or null. */
  get playingMusic(): string | null {
    return this.music?.isPlaying === true ? this.music.key : null;
  }

  /** Where the music thinks the ship is. */
  get musicPlace(): MusicPlace {
    return this.place;
  }

  /** The playing track's volume, 0 with none. */
  get musicVolume(): number {
    return this.music?.isPlaying === true ? this.music.volume : 0;
  }

  /** How many one-shot sounds have played, and the volume of the ship's own last shot, 0 before any. */
  get effects(): { played: number; lastShotVolume: number } {
    return { played: this.effectsPlayed, lastShotVolume: this.lastShotVolume };
  }

  /** The engine loop's volume as set now, 0 with none. */
  get engineLevel(): number {
    return this.engine?.volume ?? 0;
  }

  /** The music tracks held decoded (#216): in the audio cache or played by a sound. */
  get decodedMusic(): string[] {
    const keys = new Set(this.scene.cache.audio.getKeys().filter((key) => key.startsWith('music-')));
    for (const music of [this.music, ...this.fading]) {
      if (music !== undefined) {
        keys.add(music.key);
      }
    }

    return [...keys].sort();
  }

  /** How many tracks are still fading out. */
  get fadingMusic(): number {
    return this.fading.size;
  }

  /** Swaps the engine loop to match the fitted engine. */
  setEngine(id: EngineId): void {
    if (id === this.engineId) {
      return;
    }
    this.engine?.destroy();
    this.engineId = id;
    this.engineVolume = new LoopLevel(ENGINE_MIX_STEP);
    this.engineRate = new LoopLevel(ENGINE_MIX_STEP);
    this.engine = this.scene.sound.add(ENGINE_LOOPS[id], { loop: true, volume: 0 });
    this.engine.play();
  }

  update(ship: Ship, events: FrameEvents): void {
    if (this.engine !== undefined) {
      const mix = engineMix(Math.hypot(ship.vx, ship.vy), ENGINE_STATS[ship.loadout.engine].maxSpeed, ship.thrusting);
      const volume = this.engineVolume.next(mix.volume * this.soundLevel);
      if (volume !== undefined) {
        this.engine.setVolume(volume);
      }
      const rate = this.engineRate.next(mix.rate);
      if (rate !== undefined) {
        this.engine.setRate(rate);
      }
    }
    for (const weapon of events.charges) {
      const key = CHARGE_SOUNDS[weapon];
      if (key !== undefined) {
        this.effect(key, { volume: CHARGE_VOLUME, detune: CHARGE_DETUNE });
      }
    }
    const volleys = new Set<string>();
    for (const shot of events.shots) {
      // Weapons that fire every muzzle at once (the zapper's two prongs) get one sound per volley.
      const volley = WEAPON_STATS[shot.weapon].alternate ? `${shot.weapon}-${shot.muzzle}-${volleys.size}` : shot.weapon;
      if (volleys.has(volley)) {
        continue;
      }
      volleys.add(volley);
      const key = nextVariant(SHOT_SOUNDS[shot.weapon], this.shots++);
      if (key !== undefined) {
        this.lastShotVolume = this.effect(key, { volume: SHOT_VOLUME, detune: shotDetune(Math.random) }) ?? this.lastShotVolume;
      }
    }
    for (const expired of events.expired) {
      const key = isWeapon(expired.kind) ? EXPIRE_SOUNDS[expired.kind] : undefined;
      if (key !== undefined) {
        this.effect(key, { volume: EXPIRE_VOLUME, detune: shotDetune(Math.random) });
      }
    }
  }

  /** Another player's shot: the same sound, quieter. */
  remoteShot(weapon: WeaponId): void {
    const key = nextVariant(SHOT_SOUNDS[weapon], this.shots++);
    if (key !== undefined) {
      this.effect(key, { volume: SHOT_VOLUME * REMOTE_SHOT_VOLUME, detune: shotDetune(Math.random) });
    }
  }

  /** An enemy's shot: their own laser, soft and a little low. */
  enemyShot(): void {
    this.effect(ENEMY_SHOT_SOUND, { volume: ENEMY_SHOT_VOLUME, detune: ENEMY_SHOT_DETUNE + shotDetune(Math.random) });
  }

  enemyDestroyed(): void {
    this.effect(ENEMY_EXPLOSION_SOUND, { volume: EXPIRE_VOLUME, detune: shotDetune(Math.random) });
  }

  /** A derelict teleporting away (#190), or a Dreadnought (#223). */
  teleported(): void {
    this.effect(TELEPORT_SOUND, { volume: TELEPORT_VOLUME });
  }

  /** A Dreadnought coming to raid (#223): the teleport's sound, an octave down, louder, twice. */
  raidWarned(): void {
    for (const delay of RAID_WARNING_DELAYS) {
      this.effect(TELEPORT_SOUND, { volume: RAID_WARNING_VOLUME, detune: RAID_WARNING_DETUNE, delay });
    }
  }

  shieldSwitched(): void {
    this.effect(SHIELD_SOUND, { volume: UI_VOLUME });
  }

  /** A force field zap (#127), at a volume from 0 to 1: a random one, never the last one again. */
  fieldZap(volume: number): void {
    const key = randomVariant(FIELD_ZAP_SOUNDS, this.lastZap, Math.random);
    this.lastZap = key;
    if (key !== undefined) {
      this.effect(key, { volume });
    }
  }

  partSwitched(): void {
    this.effect(PART_SWITCH_SOUND, { volume: UI_VOLUME });
  }

  /** Sets the volume of the sound effects and the engine in percent, leaving the music alone; 0 plays none (#437). */
  setSoundVolume(volume: number): void {
    this.settings.sound = volume;
  }

  /** Sets the music's volume in percent, leaving the sound effects alone; 0 stops it (#437). */
  setMusicVolume(volume: number): void {
    // An arrow at either end changes nothing, and mustn't cut a crossfade.
    if (volume === this.settings.music) {
      return;
    }
    this.settings.music = volume;
    // A track fading out would otherwise fade from the old level.
    for (const music of this.fading) {
      this.discard(music);
    }
    if (volume <= 0) {
      this.stopMusic();
    } else if (this.music === undefined) {
      this.playMusic();
    } else {
      this.scene.tweens.killTweensOf(this.music);
      this.music.setVolume(this.musicLevel);
    }
  }

  /** Crossfades to the place's music when the ship moves to another place (#187), once that track is decoded. */
  setMusicPlace(place: MusicPlace): void {
    if (place === this.place) {
      return;
    }
    this.place = place;
    this.fadeInNext = true;
    this.playMusic();
  }

  /**
   * Downloads the music after the game has started, so it never delays the
   * first frame, and keeps the files; Phaser's loader would decode every track.
   */
  private downloadMusic(sound: Phaser.Sound.WebAudioSoundManager): MusicTracks<AudioBuffer> {
    const { ogg, mp3 } = this.scene.game.device.audio;
    const files = musicFiles();
    const urls = new Map(files.map((file) => [file.key, playableUrl(file.urls, { ogg, mp3 })]));
    const cache = this.scene.cache.audio;
    const tracks = new MusicTracks<AudioBuffer>({
      download: async (key) => {
        const url = urls.get(key);
        if (url === undefined) {
          throw new Error('no music file this browser plays');
        }
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`error downloading ${url}: ${String(response.status)}`);
        }

        return response.arrayBuffer();
      },
      decode: (bytes) => sound.context.decodeAudioData(bytes),
      hold: (key, track) => cache.add(key, track),
      drop: (key) => cache.remove(key),
      ready: () => {
        this.playMusic();
      },
      failed: (key, err) => {
        console.warn(`error loading ${key}:`, err);
      },
      inUse: (key) => this.music?.key === key || [...this.fading].some((music) => music.key === key),
    });
    void tracks.prefetch(files.map((file) => file.key)).then((all) => {
      this.musicLoaded = all;
    });

    return tracks;
  }

  /** Loads the music through Phaser's loader, after the game has started; each track plays once it's in. */
  private loadMusic(): void {
    const loader = this.scene.load;
    for (const file of musicFiles()) {
      loader.audio(file.key, file.urls);
    }
    const loaded = (): void => {
      this.playMusic();
    };
    loader.on(Phaser.Loader.Events.FILE_COMPLETE, loaded);
    loader.once(Phaser.Loader.Events.COMPLETE, () => {
      loader.off(Phaser.Loader.Events.FILE_COMPLETE, loaded);
      this.musicLoaded = true;
      this.playMusic();
    });
    loader.start();
  }

  /** The music's own level, scaled by the Music setting. */
  private get musicLevel(): number {
    return (MUSIC_VOLUME * this.settings.music) / 100;
  }

  /** The sound effects' and the engine's level, from the Sound setting. */
  private get soundLevel(): number {
    return this.settings.sound / 100;
  }

  /** Plays the place's track, crossfading from the one playing, once it's decoded. */
  private playMusic(): void {
    const key = this.settings.music > 0 ? MUSIC[this.place] : undefined;
    // Asked before anything else, so the track decodes while audio is locked, and a decode for a place left behind loses.
    const decoded = this.tracks?.want(key) ?? (key !== undefined && this.scene.cache.audio.exists(key));
    if (key === undefined) {
      return;
    }
    if (this.music?.key === key) {
      // Back before the other place's track was ready: no crossfade is pending.
      this.fadeInNext = false;

      return;
    }
    // Browsers keep audio locked until the first click or key press.
    if (this.scene.sound.locked) {
      if (!this.awaitingUnlock) {
        this.awaitingUnlock = true;
        this.scene.sound.once(Phaser.Sound.Events.UNLOCKED, () => {
          this.awaitingUnlock = false;
          this.playMusic();
        });
      }

      return;
    }
    const fading = [...this.fading].find((sound) => sound.key === key);
    if (fading !== undefined) {
      this.fadeOutMusic();
      this.fading.delete(fading);
      this.music = fading;
      this.fadeInNext = false;
      this.fadeTo(fading, this.musicLevel);

      return;
    }
    if (!decoded) {
      return;
    }
    this.fadeOutMusic();
    const music = this.scene.sound.add(key, { volume: this.fadeInNext ? 0 : this.musicLevel, loop: true });
    this.music = music;
    music.play();
    if (this.fadeInNext) {
      this.fadeInNext = false;
      this.fadeTo(music, this.musicLevel);
    }
  }

  /**
   * Plays a one-shot sound, unless the sound is paused (the window has no
   * focus, or the browser hasn't unlocked audio yet): a sound started then
   * would wait, and play with all the others when the sound resumes (#322).
   * Its volume is scaled by the Sound setting, and at off it doesn't play.
   * Returns the volume it played at, or undefined when it didn't play.
   */
  private effect(key: string, config: Phaser.Types.Sound.SoundConfig): number | undefined {
    const sound = this.scene.sound;
    if (this.settings.sound <= 0 || (sound instanceof Phaser.Sound.WebAudioSoundManager && sound.context.state !== 'running')) {
      return undefined;
    }
    const volume = (config.volume ?? 1) * this.soundLevel;
    sound.play(key, { ...config, volume });
    this.effectsPlayed++;

    return volume;
  }

  private fadeOutMusic(): void {
    if (this.music !== undefined) {
      this.fadeOut(this.music);
      this.music = undefined;
    }
  }

  private fadeOut(music: Sound): void {
    this.fading.add(music);
    this.fadeTo(music, 0, () => {
      this.discard(music);
    });
  }

  private fadeTo(music: Sound, volume: number, done?: () => void): void {
    this.scene.tweens.killTweensOf(music);
    this.scene.tweens.add({ targets: music, volume, duration: MUSIC_FADE_MS, onComplete: () => done?.() });
  }

  /** Drops a track that has faded out or been switched off, and its decoded sound once no other plays it. */
  private discard(music: Sound): void {
    this.scene.tweens.killTweensOf(music);
    this.fading.delete(music);
    music.destroy();
    if (this.music?.key !== music.key && ![...this.fading].some((sound) => sound.key === music.key)) {
      this.tracks?.release(music.key);
    }
  }

  private stopMusic(): void {
    this.tracks?.want(undefined);
    const music = this.music;
    this.music = undefined;
    for (const sound of [...this.fading, ...(music === undefined ? [] : [music])]) {
      this.discard(sound);
    }
  }
}
