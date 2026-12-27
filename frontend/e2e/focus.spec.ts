import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { setHidden } from './visibility.ts';

/** How long each frame is kept busy, so the game draws well below 60 fps on any machine, as on a slow computer. */
const BUSY_FRAME_MS = 30;
/** How long each measurement runs. */
const MEASURE_MS = 1000;
/** How near real time the game must run: a frame's game time over its real time. */
const MIN_GAME_SPEED = 0.8;
/** How long the audio may take to resume once focus is back. */
const RESUME_TIMEOUT_MS = 10_000;
/** The shots fired while the audio is paused: each would start a sound, were they not dropped. */
const PAUSED_SHOTS = 3;
/**
 * How long a one-shot sound may last, in seconds: the longest is 1.3 s, and
 * the game's loops, the engine and the music, last 5 s and more. Phaser starts
 * each pass of a loop itself, and a late pass starts at once, even while the
 * audio is paused (#486).
 */
const ONE_SHOT_MAX_S = 2;

/** A sound source started, and whether the audio was running then. */
interface Started {
  at: number;
  running: boolean;
}

/**
 * Records every one-shot sound that starts at once; a loop's passes aren't
 * counted. A sound started while the audio is suspended waits, and plays the
 * moment the audio resumes.
 */
const recordStarts = (page: Page): Promise<void> =>
  page.evaluate((oneShotMax) => {
    const started: Started[] = [];
    const contexts = new Set<BaseAudioContext>();
    Object.assign(window, { started, contexts });
    const proto = BaseAudioContext.prototype;
    const create = Reflect.get<BaseAudioContext, 'createBufferSource'>(proto, 'createBufferSource');
    proto.createBufferSource = function (this: BaseAudioContext): AudioBufferSourceNode {
      contexts.add(this);
      const source = create.call(this);
      const start = source.start.bind(source);
      source.start = (when?: number, offset?: number, duration?: number): void => {
        if ((when ?? 0) <= this.currentTime && (source.buffer?.duration ?? 0) < oneShotMax) {
          started.push({ at: performance.now(), running: this.state === 'running' });
        }
        start(when, offset, duration);
      };

      return source;
    };
  }, ONE_SHOT_MAX_S);

/** The state of each audio context that recordStarts saw make a sound. */
const audioStates = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...(window as unknown as { contexts: Set<BaseAudioContext> }).contexts].map((c) => c.state));

/** The sounds started at or after from, on the page's clock. */
const startsSince = (page: Page, from: number): Promise<Started[]> =>
  page.evaluate((since) => (window as unknown as { started: Started[] }).started.filter((s) => s.at >= since), from);

/** Keeps every frame busy for ms, as a slow computer would be. */
const slowDown = (page: Page, ms: number): Promise<void> =>
  page.evaluate((busy) => {
    const spin = (): void => {
      const end = performance.now() + busy;
      while (performance.now() < end) {
        // Busy, like a frame that takes long to draw.
      }
      requestAnimationFrame(spin);
    };
    requestAnimationFrame(spin);
  }, ms);

/**
 * How fast the game runs over the next ms, measured from the frames: the
 * game time Phaser gives the frames over the real time between them, both
 * over the same frames. 1 is real time.
 */
const gameSpeed = (page: Page, ms: number): Promise<number> =>
  page.evaluate(async (duration) => {
    // The game steps before this in each frame, so gameMs already counts the frame stamped.
    const frame = async (): Promise<{ at: number; game: number }> => {
      const at = await new Promise<number>((resolve) => requestAnimationFrame(resolve));

      return { at, game: window.voidmarch?.gameMs ?? 0 };
    };
    const first = await frame();
    let last = first;
    while (last.at - first.at < duration) {
      last = await frame();
    }

    return (last.game - first.game) / (last.at - first.at);
  }, ms);

/** The page's clock. */
const now = (page: Page): Promise<number> => page.evaluate(() => performance.now());

/** The window losing or getting back focus, as when the player clicks another window and back. */
const setFocus = (page: Page, focus: boolean): Promise<void> =>
  page.evaluate((f) => {
    window.dispatchEvent(new Event(f ? 'focus' : 'blur'));
  }, focus);

/** Starts the game with its audio unlocked, and gives the point the mouse clicked. */
async function startGame(page: Page): Promise<{ x: number; y: number }> {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  // Browsers keep audio locked until the first input.
  const box = await page.locator('#game canvas').boundingBox();
  const at = { x: (box?.x ?? 0) + 100, y: (box?.y ?? 0) + 100 };
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await state(page)).audio.backend).toBe('webaudio');
  await expect.poll(async () => (await state(page)).audio.locked).toBe(false);

  return at;
}

// The mouse aims and fires wherever it is.
test.use({ controls: 'game' });

test('a window plays in real time without focus and once it gets focus back (#322)', async ({ page }) => {
  await startGame(page);
  await slowDown(page, BUSY_FRAME_MS);
  const focused = await gameSpeed(page, MEASURE_MS);
  await setFocus(page, false);
  const blurred = await gameSpeed(page, MEASURE_MS);
  await setFocus(page, true);
  const returned = await gameSpeed(page, MEASURE_MS);

  console.log(
    `${test.info().project.name} game speed: focused ${focused.toFixed(2)}, without focus ${blurred.toFixed(2)}, focus back ${returned.toFixed(2)}`,
  );
  expect(focused, 'game speed with focus').toBeGreaterThan(MIN_GAME_SPEED);
  expect(blurred, 'game speed without focus').toBeGreaterThan(MIN_GAME_SPEED);
  expect(returned, 'game speed once focus is back').toBeGreaterThan(MIN_GAME_SPEED);
});

test('a tab shown again plays in real time (#322)', async ({ page }) => {
  await startGame(page);
  await slowDown(page, BUSY_FRAME_MS);
  await setFocus(page, false);
  await setHidden(page, true);
  // Time passing is the point: shown again, the game should not try to catch up on it.
  await page.waitForTimeout(2 * MEASURE_MS);
  await setHidden(page, false);
  await setFocus(page, true);
  const shown = await gameSpeed(page, MEASURE_MS);

  console.log(`${test.info().project.name} game speed once shown: ${shown.toFixed(2)}`);
  expect(shown, 'game speed once the tab shows again').toBeGreaterThan(MIN_GAME_SPEED);
});

test('sounds are dropped while the window has no focus, not played in a burst when it gets focus back (#322)', async ({ page }) => {
  const at = await startGame(page);
  await recordStarts(page);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await expect.poll(async () => (await startsSince(page, 0)).length, { message: 'holding fire plays shot sounds' }).toBeGreaterThan(0);
  const firing = await startsSince(page, 0);
  await setFocus(page, false);
  await expect.poll(() => audioStates(page), { message: 'the audio pauses without focus' }).not.toContain('running');
  // Losing focus stops firing, since the release may come in another window (#445); a new press fires on.
  await page.mouse.up();
  await page.mouse.down();
  const shotsBefore = (await state(page)).shotsFired;
  await expect
    .poll(async () => (await state(page)).shotsFired - shotsBefore, { message: 'the ship fires on without focus' })
    .toBeGreaterThanOrEqual(PAUSED_SHOTS);
  expect(await audioStates(page), 'the new press leaves the audio paused').not.toContain('running');
  const shotsPaused = (await state(page)).shotsFired - shotsBefore;
  await setFocus(page, true);
  const back = await now(page);
  // The audio takes a moment to resume; on CI's Firefox, sometimes more than a second.
  await expect
    .poll(async () => (await startsSince(page, back)).some((s) => s.running), { message: 'shot sounds play again once focus is back', timeout: RESUME_TIMEOUT_MS })
    .toBe(true);
  const resumed = (await startsSince(page, back)).find((s) => s.running)?.at ?? back;
  const paused = (await startsSince(page, 0)).filter((s) => !s.running);
  await page.mouse.up();

  console.log(
    `${test.info().project.name} sounds started: ${String(firing.length)} once firing, ` +
      `${String(paused.length)} while paused (${String(shotsPaused)} shots), the first ${(resumed - back).toFixed(0)} ms after focus`,
  );
  expect(paused.length, 'sounds started while the audio was paused, which all play when it resumes').toBe(0);
});
