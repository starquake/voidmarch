import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { AutoQuality, DisplayRate, autoCandidates, autoNotice, autoStep, calmMoment, frameCounts, framesPerSecond, restartsAuto, targetFps, type AutoCandidates, type AutoSettings, type PlayFrame } from './autoquality.ts';
import { OPTION_IDS } from './options.ts';
import { AUTO_RESIZE_PAUSE_MS } from './tuning.ts';

const BOTH: AutoCandidates = { resolution: true, effects: true };
const EFFECTS: AutoCandidates = { resolution: false, effects: true };
const NONE: AutoCandidates = { resolution: false, effects: false };

/** The game's own work on the slow laptop of #143: 2.8 ms a frame. */
const LAPTOP_CPU_MS = 2.8;

/** Frames repeating the intervals in pattern until they fill seconds, each with cpuMs of the game's own work. */
function frames(pattern: readonly number[], seconds: number, cpuMs = LAPTOP_CPU_MS): PlayFrame[] {
  const out: PlayFrame[] = [];
  let total = 0;
  for (let i = 0; total < seconds * 1000; i++) {
    const ms = pattern[i % pattern.length] ?? 0;
    out.push({ ms, cpuMs });
    total += ms;
  }

  return out;
}

/** Frame times recorded in the browser: the time between drawn frames, in ms. */
function recorded(name: string): PlayFrame[] {
  const ms = JSON.parse(readFileSync(new URL(`../testdata/${name}.json`, import.meta.url), 'utf8')) as number[];

  return ms.map((m) => ({ ms: m, cpuMs: LAPTOP_CPU_MS }));
}

const AT_60 = [16.6, 16.7, 16.7, 16.8];
const AT_40 = [25];

test('a game slow all the time lowers the resolution first, then the effects (#601, decision 5)', () => {
  const slow = frames(AT_40, 15);
  assert.equal(autoStep(slow, 60, BOTH), 'resolution');
  assert.equal(autoStep(slow, 60, EFFECTS), 'effects');
  assert.equal(autoStep(slow, 60, NONE), undefined);
  assert.equal(autoStep(slow, 60, { resolution: true, effects: false }), 'resolution');
});

test('a game at 60 frames a second is left alone', () => {
  assert.equal(autoStep(frames(AT_60, 15), 60, BOTH), undefined);
});

test('a game just under 90% of 60 is slow, and just over it is not (#601, decision 7)', () => {
  assert.equal(autoStep(frames([1000 / 53.5], 15), 60, BOTH), 'resolution');
  assert.equal(autoStep(frames([1000 / 54.5], 15), 60, BOTH), undefined);
});

test('a game jumping between 60 and 30 is slow', () => {
  const jumping = frames([16.7, 33.3], 15);
  assert.ok(Math.abs(framesPerSecond(jumping) - 40) < 0.5, String(framesPerSecond(jumping)));
  assert.equal(autoStep(jumping, 60, BOTH), 'resolution');
});

test('one hitch never counts (#601, decision 7)', () => {
  const smooth = frames(AT_60, 15);
  smooth.splice(400, 0, { ms: 900, cpuMs: 900 });
  assert.ok(framesPerSecond(smooth) > 59, String(framesPerSecond(smooth)));
  assert.equal(autoStep(smooth, 60, BOTH), undefined);
});

test('on a 30 Hz display, or a browser held at 30, the game is slow only under 90% of 30 (#601, decision 7)', () => {
  assert.equal(targetFps(30), 30);
  assert.equal(targetFps(144), 60);
  assert.equal(autoStep(frames([33.4], 15), 30, BOTH), undefined);
  assert.equal(autoStep(frames([40], 15), 30, BOTH), 'resolution');
});

test('nothing is turned down when the processor is the slow part (#601, decision 8)', () => {
  assert.equal(autoStep(frames(AT_40, 15, 14), 60, BOTH), undefined, 'the game\'s own work fills 14 of 16.7 ms');
  assert.equal(autoStep(frames(AT_40, 15, 10), 60, BOTH), 'resolution', 'the game\'s own work fills 10 of 16.7 ms');
});

test('frames recorded on a GPU at 60 are left alone, and recorded in software WebGL are slow', () => {
  assert.equal(autoStep(recorded('frames-gpu'), 60, BOTH), undefined);
  assert.equal(autoStep(recorded('frames-software'), 60, BOTH), 'resolution');
});

/** Everything on Auto, on a screen above 1080p with a graphics card, before any step. */
const ON_AUTO: AutoSettings = {
  resolution: undefined,
  effects: undefined,
  effectsOn: true,
  steps: { resolution: false, effects: false },
  lowerResolution: true,
  softwareRenderer: false,
  canvasRenderer: false,
};

test('Auto may turn down both settings on Auto, each once', () => {
  assert.deepEqual(autoCandidates(ON_AUTO), BOTH);
  assert.deepEqual(autoCandidates({ ...ON_AUTO, steps: { resolution: true, effects: false } }), EFFECTS);
  assert.deepEqual(autoCandidates({ ...ON_AUTO, steps: { resolution: true, effects: true } }), NONE);
});

test('what the player picks always wins (#601, decision 4)', () => {
  assert.deepEqual(autoCandidates({ ...ON_AUTO, resolution: 'full' }), EFFECTS);
  assert.deepEqual(autoCandidates({ ...ON_AUTO, resolution: 'low' }), EFFECTS);
  assert.deepEqual(autoCandidates({ ...ON_AUTO, effects: true }), { resolution: true, effects: false });
  assert.deepEqual(autoCandidates({ ...ON_AUTO, effects: false, effectsOn: false }), { resolution: true, effects: false });
});

test('at 1080p or lower the resolution is never lowered by itself (#601, decision 5)', () => {
  assert.deepEqual(autoCandidates({ ...ON_AUTO, lowerResolution: false }), EFFECTS);
});

test('effects already off on Auto have nothing to turn down', () => {
  assert.deepEqual(autoCandidates({ ...ON_AUTO, effectsOn: false }), { resolution: true, effects: false });
});

test('nothing is turned down where WebGL draws without a graphics card (#601, decision 16)', () => {
  assert.deepEqual(autoCandidates({ ...ON_AUTO, softwareRenderer: true }), NONE);
});

test('nothing is turned down without WebGL, as without a graphics card', () => {
  assert.deepEqual(autoCandidates({ ...ON_AUTO, canvasRenderer: true }), NONE);
});

test('only play counts: not a hidden tab, a window without focus, or a screen over the game (#601, decision 9)', () => {
  const playing = { hidden: false, focused: true, screen: '' };
  assert.equal(frameCounts(playing), true);
  assert.equal(frameCounts({ ...playing, screen: 'down' }), true, 'the ship down is still play');
  assert.equal(frameCounts({ ...playing, hidden: true }), false);
  assert.equal(frameCounts({ ...playing, focused: false }), false);
  for (const screen of ['settings', 'map', 'intro', 'victory', 'squadrons', 'elsewhere']) {
    assert.equal(frameCounts({ ...playing, screen }), false, screen);
  }
});

test('only a change to Effects or Resolution starts Auto\'s 15 seconds again (#601, decision 4)', () => {
  for (const id of OPTION_IDS) {
    assert.equal(restartsAuto(id), id === 'effects' || id === 'resolution', id);
  }
});

test('a calm moment has a screen open, the ship down, or no enemy within 640 (#601, decision 12)', () => {
  assert.equal(calmMoment('', 641), true);
  assert.equal(calmMoment('', 640), false);
  assert.equal(calmMoment('', 100), false);
  assert.equal(calmMoment('settings', 100), true);
  assert.equal(calmMoment('down', 100), true);
  assert.equal(calmMoment('', Infinity), true, 'no enemy near');
});

/** Feeds tracker frames of ms from start for seconds, with counts, and returns when they ended. */
function play(tracker: AutoQuality, start: number, seconds: number, ms: number, counts = true): number {
  let now = start;
  while (now < start + seconds * 1000) {
    now += ms;
    tracker.frame(ms, LAPTOP_CPU_MS, now, counts);
  }

  return now;
}

test('the first 10 seconds of play don\'t count, then 15 seconds are judged (#601, decision 9)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10, 25);
  assert.equal(tracker.full, false, 'the first 10 seconds');
  assert.equal(tracker.check(now, 60, BOTH), undefined);
  now = play(tracker, now, 14.9, 25);
  assert.equal(tracker.check(now, 60, BOTH), undefined, 'not 15 seconds yet');
  now = play(tracker, now, 0.2, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
});

test('the first 10 seconds start with the first frame that counts, after the intro (#601, decision 9)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 30, 25, false);
  now = play(tracker, now, 10, 25);
  now = play(tracker, now, 14.9, 25);
  assert.equal(tracker.check(now, 60, BOTH), undefined, 'not 15 seconds of play yet');
  now = play(tracker, now, 0.2, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
});

test('nothing counts before play starts', () => {
  const tracker = new AutoQuality();
  const now = play(tracker, 0, 30, 25);
  assert.equal(tracker.full, false);
  assert.equal(tracker.check(now, 60, BOTH), undefined);
});

test('a hidden tab and the frame that spans its gap don\'t count (#601, decision 9)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10, 16.7);
  now = play(tracker, now, 8, 16.7);
  // Hidden: the browser draws nothing; the worker steps the game.
  now = play(tracker, now, 20, 1000, false);
  now += 20_000;
  tracker.frame(20_000, 0, now, true);
  assert.equal(tracker.full, false, 'the gap is no frame');
  now = play(tracker, now, 7.5, 16.7);
  assert.equal(tracker.check(now, 60, BOTH), undefined, 'smooth before and after');
  assert.equal(tracker.full, true);
});

test('a frame of over a second is a hitch even when it counts', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10.1, 16.7);
  now += 16_000;
  tracker.frame(16_000, 16_000, now, true);
  assert.equal(tracker.full, false);
  now = play(tracker, now, 16, 16.7);
  assert.equal(tracker.check(now, 60, BOTH), undefined);
});

test('the time after a resize doesn\'t count, and what counted before stays (#601, decision 9)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10, 25);
  now = play(tracker, now, 14, 25);
  tracker.pause(now, 2000);
  now = play(tracker, now, 2, 25);
  assert.equal(tracker.full, false, 'the 2 seconds after it');
  now = play(tracker, now, 1.1, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
});

test('a frame that spans a whole resize pause is a hitch, so it doesn\'t count', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10.1, 25);
  now = play(tracker, now, 14.8, 25);
  const fps = tracker.fps;
  tracker.pause(now, AUTO_RESIZE_PAUSE_MS);
  now += AUTO_RESIZE_PAUSE_MS + 1;
  tracker.frame(AUTO_RESIZE_PAUSE_MS + 1, LAPTOP_CPU_MS, now, true);
  assert.equal(tracker.full, false, 'the frame over the pause');
  assert.equal(tracker.fps, fps);
  play(tracker, now, 0.2, 25);
  assert.equal(tracker.full, true, 'the frames after it count again, on top of the window before the pause');
});

test('Auto doesn\'t judge in a pause', () => {
  const tracker = new AutoQuality();
  tracker.start();
  const now = play(tracker, 0, 25.1, 25);
  tracker.pause(now, 2000);
  assert.equal(tracker.check(now + 1500, 60, BOTH), undefined);
  assert.equal(tracker.check(now + 2000, 60, BOTH), 'resolution');
});

test('the frame after a moment that doesn\'t count spans part of it, so it doesn\'t count either', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 10, 25);
  now = play(tracker, now, 14.5, 25);
  now = play(tracker, now, 0.3, 25, false);
  now += 800;
  tracker.frame(800, LAPTOP_CPU_MS, now, true);
  assert.equal(tracker.full, false);
});

test('a change to the settings Auto works on drops a waiting step and needs 15 new seconds (#601, decision 4)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 25.1, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
  tracker.reset();
  const reason = { fps: 40, displayFps: 60, cpuMs: LAPTOP_CPU_MS };
  tracker.wait(reason);
  assert.deepEqual(tracker.waiting, reason, 'the lower resolution waits for a calm moment');
  tracker.reset();
  assert.equal(tracker.waiting, undefined, 'the player picked a value meanwhile');
  now = play(tracker, now, 14.9, 25);
  assert.equal(tracker.check(now, 60, BOTH), undefined, 'the frames before the change are gone');
  now = play(tracker, now, 0.2, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
});

test('Auto judges at most once a second, and a step needs 15 new seconds (#601, decision 5)', () => {
  const tracker = new AutoQuality();
  tracker.start();
  let now = play(tracker, 0, 25.1, 25);
  assert.equal(tracker.check(now, 60, BOTH), 'resolution');
  now = play(tracker, now, 0.5, 25);
  assert.equal(tracker.check(now, 60, EFFECTS), undefined, 'within a second');
  tracker.reset();
  now = play(tracker, now, 14.9, 25);
  assert.equal(tracker.check(now, 60, EFFECTS), undefined, 'within 15 seconds of the step');
  now = play(tracker, now, 0.2, 25);
  assert.equal(tracker.check(now, 60, EFFECTS), 'effects');
  assert.ok(Math.abs((tracker.fps ?? 0) - 40) < 0.1);
  assert.equal(tracker.cpuMs, LAPTOP_CPU_MS, 'the median of the game\'s own work');
});

test('with nothing left to turn down, Auto doesn\'t judge', () => {
  const tracker = new AutoQuality();
  tracker.start();
  const now = play(tracker, 0, 26, 25);
  assert.equal(tracker.check(now, 60, NONE), undefined);
  assert.equal(new AutoQuality().fps, undefined);
  assert.equal(new AutoQuality().cpuMs, undefined);
});

/** Feeds rate frames at the intervals of pattern from start for seconds, and returns when they ended. */
function show(rate: DisplayRate, start: number, seconds: number, pattern: readonly number[]): number {
  let now = start;
  for (let i = 0; now < start + seconds * 1000; i++) {
    const ms = pattern[i % pattern.length] ?? 0;
    now += ms;
    rate.frame(ms, now);
  }

  return now;
}

test('the display\'s rate is 60 until it is measured', () => {
  assert.equal(new DisplayRate().fps, 60);
});

test('the display\'s rate is what it shows by itself, through loading (#601, decision 7)', () => {
  const at = (pattern: readonly number[]): number => {
    const rate = new DisplayRate();
    show(rate, 0, 4.1, pattern);

    return Math.round(rate.fps);
  };
  assert.equal(at(AT_60), 60);
  assert.equal(at([8.3]), 120);
  assert.equal(at([33.3]), 30, 'a battery saver');
  // Loading: most frames wait for work, and a few come at the display's rate.
  assert.equal(at([16.7, 50, 120, 33.3, 16.7, 80, 16.7, 200, 16.7, 16.7]), 60);
});

test('a slow game after a fast start keeps the display\'s rate', () => {
  const rate = new DisplayRate();
  const now = show(rate, 0, 4.1, AT_60);
  show(rate, now, 60, AT_40);
  assert.equal(Math.round(rate.fps), 60);
});

test('a block with too few frames, such as a hidden tab\'s, measures nothing', () => {
  const rate = new DisplayRate();
  show(rate, 0, 10, [1000]);
  assert.equal(rate.fps, 60);
  show(rate, 10_000, 4.1, [0, 33.3]);
  assert.equal(Math.round(rate.fps), 30);
});

test('the player is told what Auto turned down, and where to change it (#601, decision 13)', () => {
  assert.equal(autoNotice('resolution', false), 'Lower resolution, to keep the game smooth. You can change it in the settings (F2).');
  assert.equal(autoNotice('effects', false), 'Effects off, to keep the game smooth. You can change them in the settings (F2).');
  assert.equal(autoNotice('resolution', true), 'Lower resolution, to keep the game smooth. You can change it in the settings.', 'a touch screen has a Settings button, not F2');
});
