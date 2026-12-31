import { FrameTimes } from './frametimes.ts';
import type { AutoStep } from './sim/autoquality.ts';

/** How many events the recorder keeps, newest last (#481, decision 3). */
export const KEEP_EVENTS = 200;

/** How many frames' marks a long frame carries: the long one and those just before it. */
export const FRAMES_BEFORE = 3;

/** A frame is long past this many times the average of the second before it... */
const LONG_FRAME_FACTOR = 2;

/** ...and never below this, so a fast display's one late frame isn't a stutter. */
const LONG_FRAME_MIN_MS = 25;

/** A snapshot is late when it comes more than this many ticks after the one before it. */
const LATE_SNAPSHOT_TICKS = 2;

/** How many of a slow frame's scripts the report names, the slowest first. */
const KEEP_SCRIPTS = 3;

/** What happened in one frame, as counts by kind, such as "text 37x8" or "messages". */
export interface FrameMarks {
  /** How long the frame took, until the next one started, in ms. */
  ms: number;
  marks: Record<string, number>;
}

/** What the browser says took a slow frame's time, where it can (Chrome's Long Animation Frames). */
export interface SlowFrameScripts {
  ms: number;
  /** How long the frame held up input. */
  blockingMs: number;
  /** The time spent in style and layout, and in rendering, at the frame's end. */
  layoutMs: number;
  renderMs: number;
  scripts: { what: string; ms: number }[];
}

/** The game itself halted: a frame took much longer than the ones before it. */
export interface LongFrame {
  kind: 'longFrame';
  /** When the frame ended, in ms since the page opened. */
  at: number;
  ms: number;
  /** The average frame of the second before it. */
  averageMs: number;
  /** The frames up to the long one, oldest first, the long one last. */
  frames: FrameMarks[];
  browser?: SlowFrameScripts;
}

/** The game ran on, but a snapshot came late, so others may jump. */
export interface LateSnapshot {
  kind: 'lateSnapshot';
  at: number;
  /** The time since the snapshot before it. */
  gapMs: number;
  /** How long others were flown on along their velocity meanwhile, and held still after that. */
  flownOnMs: number;
  heldMs: number;
  /** How much of the gap a long frame took, if one fell in it: that long the page held the snapshot up, not the network. */
  longFrameMs?: number;
}

/** A slow frame the browser reported that no long frame matched, such as one while the game was between scenes. */
export interface SlowScript extends SlowFrameScripts {
  kind: 'slowScript';
  at: number;
}

/** Auto turned something down to keep the game smooth (#601), with the frame rates it judged by. */
export interface AutoQualityStep {
  kind: 'autoQuality';
  at: number;
  step: AutoStep;
  fps: number;
  displayFps: number;
  /** The median of the game's own work a frame, in ms. */
  cpuMs: number;
}

export type StutterEvent = LongFrame | LateSnapshot | SlowScript | AutoQualityStep;

/** The part of a Long Animation Frames entry the recorder reads. */
export interface AnimationFrameEntry {
  startTime: number;
  duration: number;
  blockingDuration: number;
  renderStart: number;
  styleAndLayoutStart: number;
  scripts: readonly { invoker: string; sourceURL: string; sourceFunctionName: string; duration: number }[];
}

/** What the report says about the device and the settings (#481, decision 3). */
export interface ReportContext {
  browser: string;
  dpr: number;
  canvas: string;
  window: string;
  renderer: string;
  /** The Resolution row as the settings show it, such as `auto (low)` (#601). */
  resolution: string;
  pixelPerfect: boolean;
  effects: boolean;
  fpsCap: boolean;
  touch: boolean;
  online: boolean;
  others: number;
  enemies: number;
}

/** The debug report: the context, the counts since play started, and the last events. */
export interface StutterReport {
  report: 'voidmarch stutters';
  sinceBootMs: number;
  context: ReportContext;
  frames: number;
  /** Every mark's kind since play started, such as "text" or "upload", to see one that happens on every frame. */
  totals: Record<string, number>;
  /** How many of the oldest events the copy left out, to fit in a GitHub comment. */
  droppedEvents?: number;
  events: StutterEvent[];
}

/**
 * Whether more than half of [from, to] lies inside [spanFrom, spanTo]. The
 * browser's frame starts a little before the game's, so the next frame's
 * slow frame always touches a long frame's end.
 */
const mostlyIn = (from: number, to: number, spanFrom: number, spanTo: number): boolean =>
  Math.min(to, spanTo) - Math.max(from, spanFrom) > (to - from) / 2;

/** Rounds to a tenth, to keep the report short. */
const tenth = (ms: number): number => Math.round(ms * 10) / 10;

/** The slowest scripts, a script named more than once counted once with its times added. */
function slowestScripts(list: readonly { what: string; ms: number }[]): { what: string; ms: number }[] {
  const scripts = new Map<string, number>();
  for (const script of list) {
    scripts.set(script.what, (scripts.get(script.what) ?? 0) + script.ms);
  }

  return [...scripts]
    .map(([what, ms]) => ({ what, ms: tenth(ms) }))
    .sort((x, y) => y.ms - x.ms)
    .slice(0, KEEP_SCRIPTS);
}

/** Two of the browser's slow frames as one: their times added up, and the slowest scripts of both. */
function joinScripts(a: SlowFrameScripts, b: SlowFrameScripts): SlowFrameScripts {
  return {
    ms: tenth(a.ms + b.ms),
    blockingMs: tenth(a.blockingMs + b.blockingMs),
    layoutMs: tenth(a.layoutMs + b.layoutMs),
    renderMs: tenth(a.renderMs + b.renderMs),
    scripts: slowestScripts([...a.scripts, ...b.scripts]),
  };
}

/** An address's file name, without its host, path or query; "page" for the page's own address. */
function fileName(url: string): string {
  const path = url.split(/[?#]/)[0] ?? '';
  const file = path.split('/').at(-1) ?? '';

  return file === '' && path.includes('://') ? 'page' : file;
}

/** A script's name in the report: its file without the path, and its function. */
function scriptName(script: AnimationFrameEntry['scripts'][number]): string {
  const where = [fileName(script.sourceURL), script.sourceFunctionName].filter((s) => s !== '').join(' ');
  // A script's own run names it by its whole address.
  const invoker = script.invoker.replace(/\S+:\/\/\S+/g, fileName);

  return where === '' || where === invoker ? invoker : `${invoker} (${where})`;
}

/** The names Phaser gives the textures it makes for itself: a random UUID. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A texture's name in the report: "text" for a canvas Phaser named itself, as it does each Text's, so a new text counts as one kind. */
export function textureName(key: string, canvas: boolean): string {
  return canvas && UUID.test(key) ? 'text' : key;
}

/**
 * Records the game's stutters (#481): long frames, with what happened in
 * the frames before them, and late snapshots, with how long others were
 * flown on. It keeps the last 200 events in memory and only counts while
 * the game runs, so it costs nothing noticeable.
 */
export class StutterRecorder {
  private readonly recorded: StutterEvent[] = [];
  /** The last frames and their marks, oldest first; the last is the frame running now. */
  private readonly recent: { ms: number; marks: Map<string, number> }[] = [];
  private readonly total = new Map<string, number>();
  private readonly times = new FrameTimes();
  private frameCount = 0;
  private started = false;
  private startedAt = 0;
  private skipNext = false;
  private lastSnapshotAt: number | undefined;
  /** The most ticks any other moving thing was drawn past its newest snapshot, since that snapshot. */
  private beyondTicks = 0;
  private hiddenNow = false;
  private lastFrameEnd = 0;
  /** The time span of the last skipped frame, such as a hidden page's gap: the browser's slow frames inside it are no stutter. */
  private skippedFrom = 0;
  private skippedTo = 0;
  /**
   * The browser's slow frames that came before their frame was judged and
   * were not long on their own. Only the very next frame() can take them, and
   * only if it is long; otherwise they are dropped.
   */
  private readonly pending: { from: number; to: number; browser: SlowFrameScripts }[] = [];
  private readonly maxFlyTicks: number;

  /** maxFlyTicks is how far past its newest snapshot a ship flies on before it holds. */
  constructor(maxFlyTicks: number) {
    this.maxFlyTicks = maxFlyTicks;
  }

  /** The events kept, oldest first. The same array every time, so reading it copies nothing. */
  get events(): readonly StutterEvent[] {
    return this.recorded;
  }

  /** Starts recording once play starts, at now, so the boot's own frames don't count. */
  start(now: number): void {
    this.started = true;
    this.startedAt = now;
    this.lastFrameEnd = now;
    this.skipNext = true;
    this.recent.length = 0;
    this.recent.push({ ms: 0, marks: new Map() });
  }

  /** Notes that the page was hidden or shown: a hidden page draws no frames, and that gap isn't a stutter. */
  setHidden(hidden: boolean): void {
    this.hiddenNow = hidden;
    this.skipNext = true;
    this.lastSnapshotAt = undefined;
    // Until the next frame ends it, the gap runs on from the last frame.
    this.skippedFrom = this.lastFrameEnd;
    this.skippedTo = Infinity;
  }

  /** Counts something that happened in the frame running now, such as "text 37x8". */
  mark(what: string): void {
    const marks = this.recent.at(-1)?.marks;
    if (!this.started || marks === undefined) {
      return;
    }
    marks.set(what, (marks.get(what) ?? 0) + 1);
    const space = what.indexOf(' ');
    const kind = space < 0 ? what : what.slice(0, space);
    this.total.set(kind, (this.total.get(kind) ?? 0) + 1);
  }

  /**
   * Ends the frame that ran for ms, until now, and starts the next. One much
   * longer than the average of the second before it is recorded, with the
   * marks of the frames up to it.
   */
  frame(ms: number, now: number): void {
    const running = this.recent.at(-1);
    if (!this.started || running === undefined) {
      return;
    }
    const averageMs = this.times.average;
    this.frameCount++;
    running.ms = ms;
    this.lastFrameEnd = now;
    const skip = this.skipNext;
    this.skipNext = false;
    if (skip) {
      this.skippedFrom = now - ms;
      this.skippedTo = now;
    } else {
      // A skipped gap stays out of the average too, or it would hide the stutters of the second after it.
      this.times.add(ms, now);
    }
    if (!skip && this.isLong(ms, averageMs)) {
      const frames = this.recent.map((f) => ({ ms: tenth(f.ms), marks: Object.fromEntries(f.marks) }));
      const browser = this.takeSlowFrames(now - ms, now);
      this.add({ kind: 'longFrame', at: tenth(now), ms: tenth(ms), averageMs: tenth(averageMs), frames, ...(browser === undefined ? {} : { browser }) });
      // The messages held up by the frame are read before the next frame starts.
      for (const e of this.recorded) {
        if (e.kind === 'lateSnapshot' && e.at - e.gapMs < now && e.at > now - ms) {
          e.longFrameMs = Math.max(e.longFrameMs ?? 0, Math.min(e.gapMs, tenth(ms)));
        }
      }
    }
    // The browser reports a frame after it ends, so what waits now is from a frame judged just now.
    this.pending.length = 0;
    // Reuses the oldest frame's map, so the marks make no new map each frame.
    const next = this.recent.length >= FRAMES_BEFORE ? this.recent.shift() : undefined;
    if (next === undefined) {
      this.recent.push({ ms: 0, marks: new Map() });

      return;
    }
    next.ms = 0;
    next.marks.clear();
    this.recent.push(next);
  }

  /** Takes the slow frames the browser reported from..to before the long frame they belong to was recorded, joined into one. */
  private takeSlowFrames(from: number, to: number): SlowFrameScripts | undefined {
    let browser: SlowFrameScripts | undefined;
    const join = (b: SlowFrameScripts): void => {
      browser = browser === undefined ? b : joinScripts(browser, b);
    };
    for (let i = this.recorded.length - 1; i >= 0; i--) {
      const e = this.recorded[i];
      if (e?.kind === 'slowScript' && mostlyIn(e.at - e.ms, e.at, from, to)) {
        this.recorded.splice(i, 1);
        join({ ms: e.ms, blockingMs: e.blockingMs, layoutMs: e.layoutMs, renderMs: e.renderMs, scripts: e.scripts });
      }
    }
    for (const p of this.pending) {
      if (mostlyIn(p.from, p.to, from, to)) {
        join(p.browser);
      }
    }

    return browser;
  }

  /** Whether a frame of ms is a stutter, when the average frame is averageMs. */
  private isLong(ms: number, averageMs: number): boolean {
    return averageMs > 0 && ms > Math.max(LONG_FRAME_MIN_MS, averageMs * LONG_FRAME_FACTOR);
  }

  /** Notes that Auto took a step at now, with the frame rate, the display's rate and the game's own work that led to it (#601). */
  autoStep(why: Omit<AutoQualityStep, 'kind' | 'at'>, now: number): void {
    if (this.started) {
      this.add({ kind: 'autoQuality', at: tenth(now), step: why.step, fps: tenth(why.fps), displayFps: tenth(why.displayFps), cpuMs: tenth(why.cpuMs) });
    }
  }

  /** Notes how many ticks past its newest snapshot a moving ship or enemy was drawn this frame. */
  beyond(ticks: number): void {
    this.beyondTicks = Math.max(this.beyondTicks, ticks);
  }

  /** Notes a snapshot that arrived at now; one long after the last is recorded. */
  snapshot(now: number, tickMs: number): void {
    const last = this.lastSnapshotAt;
    this.lastSnapshotAt = now;
    const beyond = this.beyondTicks;
    this.beyondTicks = 0;
    if (!this.started || this.hiddenNow || last === undefined || now - last <= LATE_SNAPSHOT_TICKS * tickMs) {
      return;
    }
    // A long frame holds up the messages too: then the page was late, not necessarily the network.
    const longFrameMs = this.recorded.reduce(
      (most, e) => (e.kind === 'longFrame' && e.at - e.ms < now && e.at > last ? Math.max(most, e.ms) : most),
      0,
    );
    const gapMs = tenth(now - last);
    this.add({
      kind: 'lateSnapshot',
      at: tenth(now),
      gapMs,
      flownOnMs: tenth(Math.min(beyond, this.maxFlyTicks) * tickMs),
      heldMs: tenth(Math.max(0, beyond - this.maxFlyTicks) * tickMs),
      ...(longFrameMs > 0 ? { longFrameMs: Math.min(gapMs, longFrameMs) } : {}),
    });
  }

  /** Forgets the last snapshot, after a reconnect, so the wait for the first one isn't a late one. */
  reconnected(): void {
    this.lastSnapshotAt = undefined;
    this.beyondTicks = 0;
  }

  /**
   * Adds what the browser says took a slow frame's time to the long frame it
   * mostly lies in. One with no long frame yet is its own event when it is
   * long for this device; otherwise it waits for the next frame, which takes
   * it if that frame is long.
   */
  slowFrame(entry: AnimationFrameEntry): void {
    const end = entry.startTime + entry.duration;
    // The browser reports a frame after it ends, so the boot's last one can come after the start, and a hidden page's after it shows.
    const skipped = entry.startTime >= this.skippedFrom && end <= this.skippedTo;
    if (!this.started || this.hiddenNow || entry.startTime < this.startedAt || skipped) {
      return;
    }
    const scripts = slowestScripts(entry.scripts.map((s) => ({ what: scriptName(s), ms: s.duration })));
    const browser: SlowFrameScripts = {
      ms: tenth(entry.duration),
      blockingMs: tenth(entry.blockingDuration),
      layoutMs: tenth(entry.styleAndLayoutStart > 0 ? end - entry.styleAndLayoutStart : 0),
      renderMs: tenth(entry.renderStart > 0 ? end - entry.renderStart : 0),
      scripts,
    };
    const match = this.recorded.findLast((e): e is LongFrame => e.kind === 'longFrame' && mostlyIn(entry.startTime, end, e.at - e.ms, e.at));
    if (match !== undefined) {
      match.browser = match.browser === undefined ? browser : joinScripts(match.browser, browser);

      return;
    }
    // On a slow device most frames are over the browser's 50 ms; only one long for this device counts on its own.
    if (this.isLong(entry.duration, this.times.average)) {
      this.add({ kind: 'slowScript', at: tenth(end), ...browser });
    } else {
      this.pending.push({ from: entry.startTime, to: end, browser });
    }
  }

  /** The report as of now, ms since the page opened. */
  report(context: ReportContext, now: number): StutterReport {
    return {
      report: 'voidmarch stutters',
      sinceBootMs: Math.round(now),
      context,
      frames: this.frameCount,
      totals: Object.fromEntries(this.total),
      events: [...this.recorded],
    };
  }

  private add(event: StutterEvent): void {
    this.recorded.push(event);
    if (this.recorded.length > KEEP_EVENTS) {
      this.recorded.shift();
    }
  }
}

/** The longest report the copy makes: a GitHub comment holds 65,536 characters, and this leaves room for a line about it. */
export const REPORT_MAX_CHARS = 60_000;

/** What the report adds around its events: the events' name, the brackets and the line ends. */
const REPORT_FRAME_CHARS = 32;

/**
 * The report as JSON, one event to a line, so it reads well pasted on a
 * ticket. A report longer than REPORT_MAX_CHARS leaves out its oldest events
 * and says how many.
 */
export function formatReport(report: StutterReport): string {
  const { events, ...head } = report;
  const lines = events.map((e) => `  ${JSON.stringify(e)}`);
  // Each line, and the comma and line end after it.
  let size = lines.reduce((sum, line) => sum + line.length + 2, 0);
  let dropped = 0;
  const top = (): string => JSON.stringify(dropped === 0 ? head : { ...head, droppedEvents: dropped }, null, 1).replace(/\n}$/, '');
  while (dropped < lines.length && top().length + size + REPORT_FRAME_CHARS > REPORT_MAX_CHARS) {
    size -= (lines[dropped]?.length ?? 0) + 2;
    dropped++;
  }
  const kept = lines.slice(dropped).join(',\n');

  return `${top()},\n "events": [${kept === '' ? '' : `\n${kept}\n `}]\n}`;
}

/** The toasts after F9 (#481, decision 4); the settings' button says it on itself. */
export const REPORT_COPIED = 'Debug report copied';
export const REPORT_NOT_COPIED = 'Could not copy the debug report';

/** Copies text to the clipboard; whether it worked. A browser without the clipboard, or one that refuses, gives false. */
export async function copyText(text: string, clipboard: Pick<Clipboard, 'writeText'> | undefined): Promise<boolean> {
  if (clipboard === undefined) {
    return false;
  }
  try {
    await clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}
