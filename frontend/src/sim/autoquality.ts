import type { OptionId } from './options.ts';
import {
  AUTO_CALM_DISTANCE,
  AUTO_CHECK_MS,
  AUTO_CPU_SHARE,
  AUTO_HITCH_MS,
  AUTO_HITCH_SHARE,
  AUTO_SLOW_SHARE,
  AUTO_TARGET_FPS,
  AUTO_WARMUP_MS,
  AUTO_WINDOW_MS,
  DISPLAY_RATE_BLOCK_MS,
  DISPLAY_RATE_MIN_FRAMES,
  DISPLAY_RATE_SHARE,
} from './tuning.ts';

/** A step Auto takes to keep the game smooth (#601), in decision 5's order: the resolution first, then the effects. */
export type AutoStep = 'resolution' | 'effects';

/** What Auto may still turn down: a setting on Auto that is not down yet, and for the resolution, a screen above 1080p. */
export interface AutoCandidates {
  resolution: boolean;
  effects: boolean;
}

/** The steps Auto took, in this browser (#601, decision 11). */
export interface AutoSteps {
  resolution: boolean;
  effects: boolean;
}

/** What Auto needs to know of the settings to say what it may turn down. */
export interface AutoSettings {
  /** The player's picks, or undefined for Auto. */
  resolution: 'full' | 'low' | undefined;
  effects: boolean | undefined;
  /** Whether the effects show now. */
  effectsOn: boolean;
  steps: AutoSteps;
  /** Whether the screen is above 1080p, with a lower whole zoom (decision 6). */
  lowerResolution: boolean;
  /** Whether WebGL draws without a graphics card (#234). */
  softwareRenderer: boolean;
  /** Whether the game draws without WebGL. */
  canvasRenderer: boolean;
}

/**
 * What Auto may still turn down (#601): only a setting on Auto (decision
 * 4), the resolution only above 1080p (decision 5), each once, and nothing
 * where WebGL draws without a graphics card (decision 16) or there is no
 * WebGL, for the same reason.
 */
export function autoCandidates(settings: AutoSettings): AutoCandidates {
  if (settings.softwareRenderer || settings.canvasRenderer) {
    return { resolution: false, effects: false };
  }

  return {
    resolution: settings.resolution === undefined && settings.lowerResolution && !settings.steps.resolution,
    effects: settings.effects === undefined && settings.effectsOn && !settings.steps.effects,
  };
}

/** What Auto needs to know of the page at a frame: the screen open, as the scene names it, or '' in play. */
export interface PageMoment {
  hidden: boolean;
  focused: boolean;
  screen: string;
}

/** Whether a frame counts as play (#601, decision 9): a visible tab with focus, and no screen over the game but the down panel. */
export function frameCounts(moment: PageMoment): boolean {
  return !moment.hidden && moment.focused && (moment.screen === '' || moment.screen === 'down');
}

/** Whether the lower resolution may come now, at the cost of a long frame (#601, decision 12): a screen open, the ship down, or no enemy within 640. */
export function calmMoment(screen: string, enemyDistance: number): boolean {
  return screen !== '' || enemyDistance > AUTO_CALM_DISTANCE;
}

/** Whether a change to the option id starts Auto's 15 seconds again: only the two settings Auto works on (#601, decision 4). */
export function restartsAuto(id: OptionId): boolean {
  return id === 'effects' || id === 'resolution';
}

/** What led Auto to a step, for the debug report: the frame rate, the display's rate and the median of the game's own work a frame in ms (#601). */
export interface AutoReason {
  fps: number;
  displayFps: number;
  cpuMs: number;
}

/** One frame of play: the real time since the frame before, and the game's own work in it, both in ms. */
export interface PlayFrame {
  ms: number;
  cpuMs: number;
}

/** What the notice says when Auto takes step (#601, decision 13); a touch screen opens the settings with its button, not F2. */
export function autoNotice(step: AutoStep, touch: boolean): string {
  const where = touch ? 'the settings' : 'the settings (F2)';

  return step === 'resolution' ? `Lower resolution, to keep the game smooth. You can change it in ${where}.` : `Effects off, to keep the game smooth. You can change them in ${where}.`;
}

/** The frame rate Auto holds the game to: 60, or less on a display or browser that shows fewer by itself (#601, decision 7). */
export function targetFps(displayFps: number): number {
  return Math.min(AUTO_TARGET_FPS, displayFps);
}

/** The frames a second over frames, leaving out the longest 1%, so one hitch never counts (#601, decision 7). */
export function framesPerSecond(frames: readonly PlayFrame[]): number {
  const kept = frames
    .map((f) => f.ms)
    .sort((a, b) => a - b)
    .slice(0, frames.length - Math.ceil(frames.length * AUTO_HITCH_SHARE));
  const ms = kept.reduce((sum, m) => sum + m, 0);

  return ms > 0 ? (kept.length * 1000) / ms : 0;
}

/** The median of the game's own work a frame, in ms. */
export function medianCpu(frames: readonly PlayFrame[]): number {
  const sorted = frames.map((f) => f.cpuMs).sort((a, b) => a - b);

  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * The step to take after a window of play, or undefined (#601). It turns
 * something down only when the game is slow: under 90% of the target frame
 * rate (decision 7). Not when the processor is the slow part, since fewer
 * pixels don't help then (decision 8). The resolution goes first (decision 5).
 */
export function autoStep(frames: readonly PlayFrame[], displayFps: number, can: AutoCandidates): AutoStep | undefined {
  const target = targetFps(displayFps);
  if (frames.length === 0 || framesPerSecond(frames) >= target * AUTO_SLOW_SHARE) {
    return undefined;
  }
  if (medianCpu(frames) > (1000 / target) * AUTO_CPU_SHARE) {
    return undefined;
  }
  if (can.resolution) {
    return 'resolution';
  }

  return can.effects ? 'effects' : undefined;
}

/**
 * Keeps the last 15 seconds of play that count (#601, decision 9), and says
 * at most once a second which step to take. The first 10 seconds of play
 * don't count, nor a pause such as the time after a resize, nor a frame the
 * scene says doesn't count. The frame after a gap spans it, so it is left
 * out too.
 */
export class AutoQuality {
  private readonly frames: PlayFrame[] = [];
  private totalMs = 0;
  private started = false;
  private playing = false;
  private quietUntil = Infinity;
  private skipNext = true;
  private checkedAt = -Infinity;
  private lowWaiting: AutoReason | undefined;

  /** Whether the window holds 15 seconds of play. */
  get full(): boolean {
    return this.totalMs >= AUTO_WINDOW_MS;
  }

  /** The frames a second in the window, or undefined while it is empty. */
  get fps(): number | undefined {
    return this.frames.length === 0 ? undefined : framesPerSecond(this.frames);
  }

  /** The median of the game's own work a frame in the window, in ms, or undefined while it is empty. */
  get cpuMs(): number | undefined {
    return this.frames.length === 0 ? undefined : medianCpu(this.frames);
  }

  /** What led to the lower resolution while it waits for a calm moment (decision 12), or undefined. */
  get waiting(): AutoReason | undefined {
    return this.lowWaiting;
  }

  /** The game is up: its first 10 seconds of play start with the first frame that counts. */
  start(): void {
    this.started = true;
    this.clear();
  }

  /** Nothing counts until ms after now, such as after a resize; what counted before stays. */
  pause(now: number, ms: number): void {
    this.quietUntil = Math.max(this.quietUntil, now + ms);
  }

  /**
   * Notes a frame that took ms, with cpuMs of the game's own work, and ended
   * at now; counts says whether this moment counts at all. A frame of over a
   * second is a hitch, never a frame rate, so it is left out.
   */
  frame(ms: number, cpuMs: number, now: number, counts: boolean): void {
    if (counts && this.started && !this.playing) {
      this.playing = true;
      this.quietUntil = now + AUTO_WARMUP_MS;
    }
    if (!counts || now < this.quietUntil) {
      this.skipNext = true;

      return;
    }
    if (this.skipNext || ms > AUTO_HITCH_MS) {
      this.skipNext = false;

      return;
    }
    this.frames.push({ ms, cpuMs });
    this.totalMs += ms;
    let first = this.frames[0];
    while (first !== undefined && this.totalMs - first.ms >= AUTO_WINDOW_MS) {
      this.frames.shift();
      this.totalMs -= first.ms;
      first = this.frames[0];
    }
  }

  /** The step to take now, at most once a second, only with a full window and outside a pause, or undefined. */
  check(now: number, displayFps: number, can: AutoCandidates): AutoStep | undefined {
    if (!this.full || now < this.quietUntil || now - this.checkedAt < AUTO_CHECK_MS || (!can.resolution && !can.effects)) {
      return undefined;
    }
    this.checkedAt = now;

    return autoStep(this.frames, displayFps, can);
  }

  /** Auto chose the lower resolution for reason, which waits for a calm moment. */
  wait(reason: AutoReason): void {
    this.lowWaiting = reason;
  }

  /**
   * A setting Auto works on changed, by Auto or the player: the frames so
   * far are of the old one, so the next step needs 15 new seconds, and a
   * step still waiting is dropped, since the player's pick wins (decision 4).
   */
  reset(): void {
    this.lowWaiting = undefined;
    this.clear();
  }

  private clear(): void {
    this.frames.length = 0;
    this.totalMs = 0;
    this.skipNext = true;
  }
}

/**
 * What the display or browser shows by itself, in frames a second (#601,
 * decision 7), from the time the page opens. For each 2 seconds of frames it
 * takes a short interval that most frames reach, which loading and a slow
 * game rarely beat, and keeps the fastest. A battery saver that holds the
 * browser at 30 shows 30.
 */
export class DisplayRate {
  private best = 0;
  private readonly block: number[] = [];
  private blockStart: number | undefined;

  /** The display's rate, or 60 before a block of frames has been seen. */
  get fps(): number {
    return this.best > 0 ? this.best : AUTO_TARGET_FPS;
  }

  /** Notes a frame that took ms and ended at now. */
  frame(ms: number, now: number): void {
    this.blockStart ??= now;
    if (ms > 0) {
      this.block.push(ms);
    }
    if (now - this.blockStart < DISPLAY_RATE_BLOCK_MS) {
      return;
    }
    if (this.block.length >= DISPLAY_RATE_MIN_FRAMES) {
      const sorted = this.block.sort((a, b) => a - b);
      const interval = sorted[Math.floor(sorted.length * DISPLAY_RATE_SHARE)] ?? 0;
      if (interval > 0) {
        this.best = Math.max(this.best, 1000 / interval);
      }
    }
    this.block.length = 0;
    this.blockStart = now;
  }
}
