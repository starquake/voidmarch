import type { Page } from '@playwright/test';

import { CODE_BYTES, FILE_BYTES } from '../src/bootsizes.gen.ts';
import { sectorRing } from '../src/sim/sectors.ts';
import { type DecodeWatch, TRACKS, decodes, releaseDecodes, trackBytes, watchDecodes } from './decodes.ts';
import { expect, test } from './fixtures.ts';
import { flyOut, state } from './hunt.ts';

/** A music file, in either format, by its hashed URL (#470). */
const MUSIC_FILE = /\/audio\/music\/[\w-]+\.(ogg|mp3)\?v=[0-9a-f]{16}$/;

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
  await expect(page.locator('#loading-what'), 'every byte is in, and the strip waits for the decode (#521)').toHaveText('Getting ready');
  await expect(strip).toBeVisible();
  expect(await page.locator('#loading-bar').getAttribute('aria-valuenow'), 'with no number').toBeNull();
  expect(await ready(page), 'the game waits for the music').toBe(false);

  await releaseDecodes(page);
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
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
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(page.locator('#loading-strip')).toBeHidden({ timeout: 0 });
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
