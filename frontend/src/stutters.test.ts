import assert from 'node:assert/strict';
import { test } from 'node:test';

import { copyText, formatReport, KEEP_EVENTS, REPORT_MAX_CHARS, StutterRecorder, textureName, type AnimationFrameEntry, type LongFrame, type ReportContext, type StutterReport } from './stutters.ts';

const FRAME = 16.7;
const TICK = 50;
const MAX_FLY_TICKS = 3;

/** A recorder that started, with a second of steady frames of ms behind it, ending at 1000. */
function started(ms = FRAME): StutterRecorder {
  const recorder = new StutterRecorder(MAX_FLY_TICKS);
  recorder.start(0);
  for (let at = 0; at <= 1000; at += ms) {
    recorder.frame(ms, at);
  }

  return recorder;
}

const context: ReportContext = {
  browser: 'test',
  dpr: 2,
  canvas: '1280x720',
  window: '640x360',
  renderer: 'webgl2 · test',
  resolution: 'full',
  pixelPerfect: false,
  effects: true,
  fpsCap: false,
  touch: false,
  online: true,
  others: 1,
  enemies: 4,
};

test('a frame twice as long as the average is recorded with what happened in the frames up to it', () => {
  const recorder = started();
  recorder.mark('loadout sparkGun');
  recorder.frame(FRAME, 1017);
  recorder.mark('text 37x8');
  recorder.mark('text 37x8');
  recorder.mark('upload');
  recorder.frame(54, 1071);

  assert.equal(recorder.events.length, 1);
  const long = recorder.events[0] as LongFrame;
  assert.equal(long.kind, 'longFrame');
  assert.equal(long.ms, 54);
  assert.equal(long.at, 1071);
  assert.equal(long.averageMs, FRAME);
  assert.deepEqual(
    long.frames.map((f) => f.marks),
    [{}, { 'loadout sparkGun': 1 }, { 'text 37x8': 2, upload: 1 }],
    'the long frame last, the frames before it first',
  );
  assert.deepEqual(
    long.frames.map((f) => f.ms),
    [FRAME, FRAME, 54],
  );
});

test('a frame is long only past twice the average and past 25 ms', () => {
  const at60 = started();
  at60.frame(33, 1033);
  const at120 = started(8.3);
  at120.frame(24, 1024);
  const at30 = started(33.3);
  at30.frame(60, 1060);
  assert.deepEqual(
    [at60, at120, at30].map((r) => r.events.length),
    [0, 0, 0],
    'one frame dropped at 60 Hz, on a 120 Hz display and at 30 fps are no stutters',
  );
  at120.frame(26, 1050);
  assert.equal(at120.events.length, 1);
});

test('nothing is recorded before play starts, and the first frame after the start or a hidden page never counts', () => {
  const recorder = new StutterRecorder(MAX_FLY_TICKS);
  recorder.mark('text 37x8');
  recorder.frame(500, 500);
  recorder.snapshot(0, TICK);
  recorder.snapshot(1000, TICK);
  recorder.slowFrame({ startTime: 0, duration: 80, blockingDuration: 30, renderStart: 0, styleAndLayoutStart: 0, scripts: [] });
  assert.equal(recorder.events.length, 0);

  recorder.start(1000);
  recorder.slowFrame({ startTime: 900, duration: 80, blockingDuration: 30, renderStart: 0, styleAndLayoutStart: 0, scripts: [] });
  recorder.frame(500, 1000);
  assert.equal(recorder.events.length, 0, 'the wait for the first frame of play, and the boot\'s last slow frame, reported late');
  for (let at = 2000; at <= 3000; at += FRAME) {
    recorder.frame(FRAME, at);
  }
  recorder.setHidden(true);
  recorder.setHidden(false);
  recorder.frame(5000, 8000);
  assert.equal(recorder.events.length, 0, 'the frames a hidden page skipped');
  for (let at = 9100; at <= 10_100; at += FRAME) {
    recorder.frame(FRAME, at);
  }
  recorder.frame(80, 10_200);
  assert.equal(recorder.events.length, 1);
  assert.deepEqual(recorder.report(context, 7000).totals, {}, 'marks before the start are not counted');
});

test('the marks count by kind since play started, to show one that happens on every frame', () => {
  const recorder = started();
  const before = recorder.report(context, 1000).frames;
  for (let i = 1; i <= 10; i++) {
    recorder.mark('text 37x8');
    recorder.mark(i % 2 === 0 ? 'upload' : 'text 12x8');
    recorder.frame(FRAME, 1000 + i * FRAME);
  }
  const report = recorder.report(context, 1234.4);
  assert.deepEqual(report.totals, { text: 15, upload: 5 });
  assert.equal(report.frames, before + 10);
  assert.equal(report.sinceBootMs, 1234);
  assert.equal(report.context, context);
});

test('a snapshot more than two ticks after the last is late, with how long others flew on and then held', () => {
  const recorder = started();
  recorder.snapshot(1000, TICK);
  recorder.beyond(0.5);
  recorder.snapshot(1100, TICK);
  assert.equal(recorder.events.length, 0, 'one snapshot missed is not late');
  recorder.beyond(1);
  recorder.beyond(5);
  recorder.beyond(2);
  recorder.snapshot(1400, TICK);
  assert.deepEqual(recorder.events, [{ kind: 'lateSnapshot', at: 1400, gapMs: 300, flownOnMs: 150, heldMs: 100 }]);
  recorder.snapshot(1600, TICK);
  assert.deepEqual(recorder.events.at(-1), { kind: 'lateSnapshot', at: 1600, gapMs: 200, flownOnMs: 0, heldMs: 0 }, 'the flying on starts again from each snapshot');
});

test('a reconnect or a hidden page forgets the last snapshot, and a hidden page records none late', () => {
  const recorder = started();
  recorder.snapshot(1000, TICK);
  recorder.reconnected();
  recorder.snapshot(9000, TICK);
  recorder.setHidden(true);
  recorder.snapshot(9500, TICK);
  recorder.snapshot(10_000, TICK);
  recorder.setHidden(false);
  recorder.snapshot(20_000, TICK);
  recorder.snapshot(20_050, TICK);
  assert.equal(recorder.events.length, 0);
});

test('the browser\'s account of a slow frame joins the long frame it overlaps, the slowest scripts first', () => {
  const recorder = started();
  recorder.frame(120, 1120);
  const entry: AnimationFrameEntry = {
    startTime: 1010,
    duration: 115,
    blockingDuration: 65,
    renderStart: 1110,
    styleAndLayoutStart: 1115,
    scripts: [
      { invoker: 'FrameRequestCallback', sourceURL: 'https://example.test/static/js/main-abc.js?x=1', sourceFunctionName: 'step', duration: 70 },
      { invoker: 'TimerHandler:setTimeout', sourceURL: '', sourceFunctionName: '', duration: 5 },
      { invoker: 'Window.onmessage', sourceURL: 'https://example.test/static/js/main-abc.js', sourceFunctionName: '', duration: 20 },
      { invoker: 'Response.json.then', sourceURL: 'https://example.test/a.js', sourceFunctionName: 'f', duration: 1 },
      { invoker: 'https://example.test/?touch=1', sourceURL: 'https://example.test/?touch=1', sourceFunctionName: '', duration: 15 },
    ],
  };
  recorder.slowFrame(entry);
  assert.equal(recorder.events.length, 1);
  assert.deepEqual((recorder.events[0] as LongFrame).browser, {
    ms: 115,
    blockingMs: 65,
    layoutMs: 10,
    renderMs: 15,
    scripts: [
      { what: 'FrameRequestCallback (main-abc.js step)', ms: 70 },
      { what: 'Window.onmessage (main-abc.js)', ms: 20 },
      { what: 'page', ms: 15 },
    ],
  });

  const script = { invoker: 'https://example.test/static/js/entry-123.js?v=2', sourceURL: '', sourceFunctionName: '', duration: 10 };
  recorder.slowFrame({ ...entry, startTime: 3000, renderStart: 0, styleAndLayoutStart: 0, scripts: [script] });
  assert.deepEqual(
    recorder.events.at(-1),
    { kind: 'slowScript', at: 3115, ms: 115, blockingMs: 65, layoutMs: 0, renderMs: 0, scripts: [{ what: 'entry-123.js', ms: 10 }] },
    'no long frame then; a script run on its own is named by its file',
  );
});

test('the recorder keeps the last 200 events', () => {
  const recorder = started();
  for (let i = 0; i < KEEP_EVENTS + 5; i++) {
    recorder.snapshot(i * 1000, TICK);
  }
  assert.equal(recorder.events.length, KEEP_EVENTS);
  assert.equal(recorder.events[0]?.at, 5000, 'the oldest dropped first');
});

test('the report is JSON, one event to a line', () => {
  const recorder = started();
  const empty = formatReport(recorder.report(context, 10));
  assert.deepEqual(JSON.parse(empty), recorder.report(context, 10));
  recorder.frame(100, 1100);
  recorder.snapshot(1200, TICK);
  recorder.snapshot(1700, TICK);
  const report = recorder.report(context, 1000);
  const text = formatReport(report);
  assert.deepEqual(JSON.parse(text), report);
  const lines = text.split('\n').filter((line) => line.startsWith('  {'));
  assert.equal(lines.length, 2);
  assert.ok(lines[1]?.includes('"lateSnapshot"'));
});

test('copying says whether the clipboard took the report', async () => {
  let copied = '';
  assert.equal(
    await copyText('report', {
      writeText: (text) => {
        copied = text;

        return Promise.resolve();
      },
    }),
    true,
  );
  assert.equal(copied, 'report');
  assert.equal(await copyText('report', { writeText: () => Promise.reject(new Error('not allowed')) }), false);
  assert.equal(await copyText('report', undefined), false, 'no clipboard, as on a page that is not https');
});

test('a stutter right after a hidden page counts: the hidden gap stays out of the average', () => {
  const recorder = started();
  recorder.setHidden(true);
  recorder.setHidden(false);
  recorder.frame(5000, 6000);
  for (let at = 6000 + FRAME; at <= 6500; at += FRAME) {
    recorder.frame(FRAME, at);
  }
  recorder.frame(80, 6580);
  assert.equal(recorder.events.length, 1);
});

test('the browser\'s slow frame with no long frame counts only when it is long for this device', () => {
  const recorder = started(50);
  const entry: AnimationFrameEntry = { startTime: 1010, duration: 55, blockingDuration: 5, renderStart: 0, styleAndLayoutStart: 0, scripts: [] };
  recorder.slowFrame(entry);
  assert.equal(recorder.events.length, 0, 'a device that runs at 50 ms a frame');
  recorder.slowFrame({ ...entry, startTime: 1100, duration: 150 });
  assert.equal(recorder.events.length, 1);
});

test('a late snapshot says when a long frame held it up, as the page then was late, not the network', () => {
  const recorder = started();
  recorder.snapshot(1000, TICK);
  recorder.frame(300, 1300);
  recorder.snapshot(1310, TICK);
  recorder.snapshot(1500, TICK);
  const late = recorder.events.filter((e) => e.kind === 'lateSnapshot');
  assert.deepEqual(
    late.map((e) => e.longFrameMs),
    [300, undefined],
  );

  const before = started();
  before.snapshot(1000, TICK);
  before.snapshot(1290, TICK);
  before.frame(300, 1300);
  const first = before.events.find((e) => e.kind === 'lateSnapshot');
  assert.equal(first?.kind === 'lateSnapshot' ? first.longFrameMs : 0, 290, 'a snapshot read before the long frame ends, as the browser does it; no more than the gap');
});

test('a canvas texture Phaser named itself counts as a text, so each new text is one kind of mark', () => {
  assert.equal(textureName('0f8b2c3e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', true), 'text');
  assert.equal(textureName('0f8b2c3e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', false), '0f8b2c3e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', 'a dynamic texture keeps its key');
  assert.equal(textureName('starlayer-near', true), 'starlayer-near', 'a canvas the game named keeps its name');
});

test('a hidden page records no slow frame of the browser\'s, in either order, while the first frame after it counts', () => {
  const entry: AnimationFrameEntry = { startTime: 0, duration: 200, blockingDuration: 150, renderStart: 0, styleAndLayoutStart: 0, scripts: [] };

  const hidden = started();
  hidden.setHidden(true);
  hidden.slowFrame({ ...entry, startTime: 1100 });
  hidden.setHidden(false);
  hidden.slowFrame({ ...entry, startTime: 2000 });
  hidden.frame(4000, 5000);
  hidden.slowFrame({ ...entry, startTime: 3000 });
  assert.deepEqual(hidden.events, [], 'reported while hidden, after it shows, and after the skipped frame');

  hidden.frame(FRAME, 5000 + FRAME);
  hidden.slowFrame({ ...entry, startTime: 4990, duration: 40 });
  assert.equal(hidden.events.length, 1, 'one that ran past the gap\'s end is the next frame\'s');
});

test('the browser\'s slow frame reported before its long frame joins it, and is not a stutter of its own', () => {
  const recorder = started();
  const entry: AnimationFrameEntry = { startTime: 1005, duration: 110, blockingDuration: 60, renderStart: 0, styleAndLayoutStart: 0, scripts: [] };
  recorder.slowFrame(entry);
  assert.equal(recorder.events[0]?.kind, 'slowScript', 'no long frame yet');
  recorder.frame(120, 1120);
  assert.equal(recorder.events.length, 1);
  const long = recorder.events.find((e): e is LongFrame => e.kind === 'longFrame');
  assert.deepEqual(long?.browser, { ms: 110, blockingMs: 60, layoutMs: 0, renderMs: 0, scripts: [] });
});

test('a report too long for a GitHub comment leaves out its oldest events, and says how many', () => {
  const marks = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`text ${String(100 + i)}x${String(20 + i)}`, i + 1]));
  const script = { what: 'FrameRequestCallback (main-0123456789abcdef.js step)', ms: 123.4 };
  const events: LongFrame[] = Array.from({ length: KEEP_EVENTS }, (_, i) => ({
    kind: 'longFrame',
    at: 100_000 + i * 1000.5,
    ms: 412.3,
    averageMs: 16.7,
    frames: [
      { ms: 16.7, marks },
      { ms: 16.7, marks },
      { ms: 412.3, marks },
    ],
    browser: { ms: 410.1, blockingMs: 360.2, layoutMs: 12.3, renderMs: 4.5, scripts: [script, script, script] },
  }));
  const report: StutterReport = { report: 'voidmarch stutters', sinceBootMs: 400_000, context, frames: 24_000, totals: { text: 1000, upload: 900 }, events };
  assert.ok(JSON.stringify(events).length > REPORT_MAX_CHARS, 'the test report is over the limit to begin with');

  const text = formatReport(report);
  assert.ok(text.length <= REPORT_MAX_CHARS, `${String(text.length)} characters`);
  const read = JSON.parse(text) as StutterReport;
  assert.ok((read.droppedEvents ?? 0) > 0);
  assert.equal((read.droppedEvents ?? 0) + read.events.length, KEEP_EVENTS);
  assert.deepEqual(read.events.at(-1), events.at(-1), 'the newest kept');
  assert.deepEqual(read.events[0], events[read.droppedEvents ?? 0], 'the oldest left out');
});

test('on a slow device the browser\'s slow frame joins its long frame in either order, though not long on its own', () => {
  const entry: AnimationFrameEntry = { startTime: 1010, duration: 60, blockingDuration: 10, renderStart: 0, styleAndLayoutStart: 0, scripts: [] };

  const entryFirst = started(40);
  entryFirst.slowFrame(entry);
  assert.deepEqual(entryFirst.events, [], 'not long for a device at 40 ms a frame, so it waits');
  entryFirst.frame(90, 1090);

  const frameFirst = started(40);
  frameFirst.frame(90, 1090);
  frameFirst.slowFrame(entry);

  const browser = { ms: 60, blockingMs: 10, layoutMs: 0, renderMs: 0, scripts: [] };
  assert.deepEqual((entryFirst.events[0] as LongFrame | undefined)?.browser, browser);
  assert.deepEqual((frameFirst.events[0] as LongFrame | undefined)?.browser, browser);

  const passed = started(40);
  passed.slowFrame(entry);
  passed.frame(40, 1040);
  passed.frame(90, 1130);
  assert.equal((passed.events[0] as LongFrame | undefined)?.browser, undefined, 'a frame that was not long drops what waited');
});

test('one long frame with two of the browser\'s slow frames is one event, in either order, with their times added up', () => {
  const script = (what: string, duration: number): AnimationFrameEntry['scripts'][number] => ({ invoker: what, sourceURL: '', sourceFunctionName: '', duration });
  const first: AnimationFrameEntry = { startTime: 1005, duration: 70, blockingDuration: 20, renderStart: 0, styleAndLayoutStart: 0, scripts: [script('a', 40), script('b', 10)] };
  const second: AnimationFrameEntry = { startTime: 1080, duration: 50, blockingDuration: 0, renderStart: 0, styleAndLayoutStart: 0, scripts: [script('c', 30), script('d', 20)] };
  const want = { ms: 120, blockingMs: 20, layoutMs: 0, renderMs: 0, scripts: [{ what: 'a', ms: 40 }, { what: 'c', ms: 30 }, { what: 'd', ms: 20 }] };

  const entriesFirst = started();
  entriesFirst.slowFrame(first);
  entriesFirst.slowFrame(second);
  entriesFirst.frame(130, 1130);
  assert.equal(entriesFirst.events.length, 1);
  assert.deepEqual((entriesFirst.events[0] as LongFrame).browser, want);

  const frameFirst = started();
  frameFirst.frame(130, 1130);
  frameFirst.slowFrame(first);
  frameFirst.slowFrame(second);
  assert.equal(frameFirst.events.length, 1);
  assert.deepEqual((frameFirst.events[0] as LongFrame).browser, want);
});

test('the next frame\'s slow frame, which only touches a long frame\'s end, stays out of it', () => {
  const entry = (startTime: number, duration: number): AnimationFrameEntry => ({ startTime, duration, blockingDuration: 0, renderStart: 0, styleAndLayoutStart: 0, scripts: [] });

  const notLongNext = started(40);
  notLongNext.frame(90, 1090);
  notLongNext.slowFrame(entry(999, 85));
  notLongNext.frame(55, 1145);
  notLongNext.slowFrame(entry(1089, 55));
  assert.deepEqual(
    notLongNext.events.map((e) => (e.kind === 'longFrame' ? e.browser?.ms : e.kind)),
    [85],
  );

  const longNext = started(40);
  longNext.frame(90, 1090);
  longNext.slowFrame(entry(999, 85));
  longNext.slowFrame(entry(1089, 85));
  longNext.frame(90, 1180);
  assert.deepEqual(
    longNext.events.map((e) => (e.kind === 'longFrame' ? e.browser?.ms : e.kind)),
    [85, 85],
  );
});

test('a script in two of a long frame\'s slow frames counts once, with its times added', () => {
  const script = (what: string, duration: number): AnimationFrameEntry['scripts'][number] => ({ invoker: what, sourceURL: '', sourceFunctionName: '', duration });
  const recorder = started();
  recorder.frame(130, 1130);
  recorder.slowFrame({ startTime: 1005, duration: 70, blockingDuration: 0, renderStart: 0, styleAndLayoutStart: 0, scripts: [script('step', 40), script('a', 25), script('b', 24)] });
  recorder.slowFrame({ startTime: 1080, duration: 50, blockingDuration: 0, renderStart: 0, styleAndLayoutStart: 0, scripts: [script('step', 30), script('c', 20)] });
  assert.deepEqual((recorder.events[0] as LongFrame).browser?.scripts, [
    { what: 'step', ms: 70 },
    { what: 'a', ms: 25 },
    { what: 'b', ms: 24 },
  ]);
});

test('a slow frame that waited joins the long frame it lies in, and one that only touches its start stays out', () => {
  const entry = (startTime: number, duration: number): AnimationFrameEntry => ({ startTime, duration, blockingDuration: 0, renderStart: 0, styleAndLayoutStart: 0, scripts: [] });

  const inside = started(40);
  inside.slowFrame(entry(1010, 60));
  inside.frame(200, 1200);
  assert.equal((inside.events[0] as LongFrame).browser?.ms, 60, 'a short one, inside the long frame');

  const waiting = started(40);
  waiting.slowFrame(entry(940, 65));
  waiting.frame(200, 1200);
  assert.deepEqual(waiting.events.map((e) => e.kind), ['longFrame']);
  assert.equal((waiting.events[0] as LongFrame).browser, undefined, 'one that waited, and only touches the start');

  const ownEvent = started(40);
  ownEvent.slowFrame(entry(900, 105));
  ownEvent.frame(200, 1200);
  assert.deepEqual(ownEvent.events.map((e) => e.kind), ['slowScript', 'longFrame']);
  assert.equal((ownEvent.events[1] as LongFrame).browser, undefined, 'one long on its own, that only touches the start');
});

test('a script one slow frame names more than once counts once, with its times added', () => {
  const script = (what: string, duration: number): AnimationFrameEntry['scripts'][number] => ({ invoker: what, sourceURL: '', sourceFunctionName: '', duration });
  const recorder = started();
  recorder.frame(130, 1130);
  recorder.slowFrame({
    startTime: 1005,
    duration: 120,
    blockingDuration: 0,
    renderStart: 0,
    styleAndLayoutStart: 0,
    scripts: [script('WebSocket.onmessage', 10), script('step', 25), script('WebSocket.onmessage', 10), script('a', 12), script('WebSocket.onmessage', 10), script('b', 11)],
  });
  assert.deepEqual((recorder.events[0] as LongFrame).browser?.scripts, [
    { what: 'WebSocket.onmessage', ms: 30 },
    { what: 'step', ms: 25 },
    { what: 'a', ms: 12 },
  ]);
});

test('a step Auto took goes into the report, with the frame rates it judged by (#601)', () => {
  const recorder = new StutterRecorder(MAX_FLY_TICKS);
  recorder.autoStep({ step: 'effects', fps: 40, displayFps: 60, cpuMs: 3 }, 500);
  assert.equal(recorder.events.length, 0, 'not before play starts');
  recorder.start(0);
  recorder.autoStep({ step: 'resolution', fps: 41.26, displayFps: 59.94, cpuMs: 2.84 }, 25_000.04);
  assert.deepEqual(recorder.events, [{ kind: 'autoQuality', at: 25_000, step: 'resolution', fps: 41.3, displayFps: 59.9, cpuMs: 2.8 }]);
});
