import type { Page } from '@playwright/test';

import { CODE_BYTES, FILE_BYTES } from '../src/bootsizes.gen.ts';
import { MUSIC } from '../src/sounds.ts';
import { sectorRing } from '../src/sim/sectors.ts';
import { expect, test } from './fixtures.ts';
import { flyOut, state } from './hunt.ts';

/** A music file, in either format, by its hashed URL (#470). */
const MUSIC_FILE = /\/audio\/music\/[\w-]+\.(ogg|mp3)\?v=[0-9a-f]{16}$/;

const TRACKS = Object.values(MUSIC);

/** Each track's size in a format, which is also the length of the bytes the browser decodes. */
function trackBytes(format: string): number[] {
  return TRACKS.map((key) => {
    const bytes = FILE_BYTES[key];

    return typeof bytes === 'object' ? (bytes[format] ?? 0) : 0;
  });
}

/** The music's decodes so far, counted by an init script. */
interface Decodes {
  started: number;
  done: number;
}

interface DecodeWatch {
  decodes: Decodes;
  releaseDecodes: () => void;
  /** When the last music decode finished, and when the game first said it was ready, as performance.now(). */
  lastDecodedAt: number;
  readyAt: number | undefined;
}

/**
 * Counts the browser's decodes of the music, told apart from the sound
 * effects by their length, and times them against the game's start. With
 * hold, each one finishes only once releaseDecodes() is called.
 */
async function watchDecodes(page: Page, hold: boolean): Promise<void> {
  const lengths = [...trackBytes('ogg'), ...trackBytes('mp3')];
  await page.addInitScript(
    ({ lengths: music, hold: holding }) => {
      const watch = window as unknown as DecodeWatch;
      const decodes = { started: 0, done: 0 };
      let release = (): void => undefined;
      const gate = holding
        ? new Promise<void>((resolve) => {
            release = resolve;
          })
        : Promise.resolve();
      watch.decodes = decodes;
      watch.releaseDecodes = () => {
        release();
      };
      watch.lastDecodedAt = 0;
      const readyYet = (): void => {
        if (window.voidmarch?.ready === true) {
          watch.readyAt = performance.now();
        } else {
          requestAnimationFrame(readyYet);
        }
      };
      requestAnimationFrame(readyYet);
      const decode = BaseAudioContext.prototype.decodeAudioData; // eslint-disable-line @typescript-eslint/unbound-method -- called with the context below
      BaseAudioContext.prototype.decodeAudioData = function (
        this: BaseAudioContext,
        data: ArrayBuffer,
        success?: DecodeSuccessCallback | null,
        failure?: DecodeErrorCallback | null,
      ): Promise<AudioBuffer> {
        if (!music.includes(data.byteLength)) {
          return decode.call(this, data, success, failure);
        }
        decodes.started += 1;

        return decode.call(
          this,
          data,
          (buffer) => {
            void gate.then(() => {
              decodes.done += 1;
              watch.lastDecodedAt = performance.now();
              success?.(buffer);
            });
          },
          failure,
        );
      };
    },
    { lengths, hold },
  );
}

const decodes = (page: Page): Promise<Decodes> => page.evaluate(() => ({ ...(window as unknown as DecodeWatch).decodes }));

/** Every music file the page asks for, as the format it asked in. */
function musicRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (MUSIC_FILE.test(request.url())) {
      urls.push(request.url());
    }
  });

  return urls;
}

const online = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
};

const ready = (page: Page): Promise<boolean> => page.evaluate(() => window.voidmarch?.ready ?? false);

/** The format the browser plays, as the entry and Phaser's loader ask it. */
const playedFormat = (page: Page): Promise<string> =>
  page.evaluate(() => (['', 'no'].includes(document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"')) ? 'mp3' : 'ogg'));

/** Every byte the bar counts, in a format, and the music's share of them. */
function barBytes(format: string): { total: number; music: number } {
  const music = trackBytes(format).reduce((sum, bytes) => sum + bytes, 0);
  const files = Object.values(FILE_BYTES).map((bytes) => (typeof bytes === 'number' ? bytes : (bytes[format] ?? 0)));
  const total = [...Object.values(CODE_BYTES), ...files].reduce((sum, bytes) => sum + bytes, 0);

  return { total, music };
}

test('the game starts only once every track is downloaded and decoded (#469)', async ({ page }) => {
  await watchDecodes(page, true);
  const requests = musicRequests(page);
  await page.goto('/');
  await expect.poll(() => decodes(page), { message: 'every track is in and decoding' }).toEqual({ started: TRACKS.length, done: 0 });

  const strip = page.locator('#loading-strip');
  await expect(page.locator('#loading-what'), 'the bar waits for the decode').toHaveText('Loading music');
  await expect(strip).toBeVisible();
  expect(Number(await page.locator('#loading-bar').getAttribute('aria-valuenow'))).toBeLessThan(100);
  expect(await ready(page), 'the game waits for the music').toBe(false);

  await page.evaluate(() => {
    (window as unknown as DecodeWatch).releaseDecodes();
  });
  await expect(strip).toBeHidden();
  await online(page);
  expect(await decodes(page)).toEqual({ started: TRACKS.length, done: TRACKS.length });
  expect(requests, 'one file per track').toHaveLength(TRACKS.length);
  const format = await playedFormat(page);
  expect(
    requests.every((url) => new URL(url).pathname.endsWith(`.${format}`)),
    `all in the format the browser plays, ${format}`,
  ).toBe(true);
});

test('the bar counts the music: while it downloads, the strip reads Loading music, the sounds are done, and the bar stays below the share of the music (#469)', async ({ page }) => {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(MUSIC_FILE, async (route) => {
    await gate;
    await route.continue();
  });
  const held = page.waitForRequest(MUSIC_FILE);
  await page.goto('/');
  await held;
  await expect(page.locator('#loading-what')).toHaveText('Loading music');
  await expect
    .poll(() => page.locator('#loading-categories li').evaluateAll((items) => items.map((li) => `${li.textContent}:${li.getAttribute('class') ?? ''}`)))
    .toEqual(['Ships:done', 'Enemies:done', 'Space:done', 'Sounds:done', 'Music:loading']);
  const { total, music } = barBytes(await playedFormat(page));
  const value = Number(await page.locator('#loading-bar').getAttribute('aria-valuenow'));
  expect(value, "the music's bytes are not in yet").toBeLessThanOrEqual(Math.floor(((total - music) * 100) / total));
  expect(await ready(page)).toBe(false);

  release();
  await expect(page.locator('#loading-strip')).toBeHidden();
  await online(page);
});

test('no music is downloaded or decoded once the game runs, also when the place changes (#469)', async ({ page }) => {
  await watchDecodes(page, false);
  const requests = musicRequests(page);
  await page.goto('/');
  await online(page);
  expect(requests, 'every track is in before play').toHaveLength(TRACKS.length);
  expect(await decodes(page)).toEqual({ started: TRACKS.length, done: TRACKS.length });
  const { lastDecodedAt, readyAt } = await page.evaluate(() => {
    const { lastDecodedAt: decoded, readyAt: started } = window as unknown as DecodeWatch;

    return { lastDecodedAt: decoded, readyAt: started };
  });
  expect(lastDecodedAt, 'every track is decoded before the game starts').toBeLessThan(readyAt ?? 0);

  // Browsers keep audio locked until the first input.
  const box = await page.locator('#game canvas').boundingBox();
  await page.mouse.click((box?.x ?? 0) + 100, (box?.y ?? 0) + 100);
  await expect.poll(async () => (await state(page)).audio.playingMusic, { timeout: 15_000 }).toBe('music-title-screen');
  await flyOut(page);
  await expect
    .poll(async () => (await state(page)).audio.playingMusic, { timeout: 15_000 })
    .toBe(`music-level-${String(sectorRing('D5'))}`);

  expect(requests, 'nothing more downloads').toHaveLength(TRACKS.length);
  expect(await decodes(page), 'nothing more decodes').toEqual({ started: TRACKS.length, done: TRACKS.length });
});
