import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

/** A static file's URL ends with its content hash (#470). */
const HASHED = /\?v=[0-9a-f]{16}$/;

test('every static file the client asks for, through play, the music and the HUD icons, is asked for by its hashed URL (#470)', async ({
  page,
}) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/static/')) {
      requested.push(url.pathname + url.search);
    }
  });

  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(page.locator('#hud-gauge .hud-slot i')).toHaveCount(3);
  // Browsers keep audio locked until the first input, and the music loads once the game runs.
  const box = await page.locator('#game canvas').boundingBox();
  await page.mouse.click((box?.x ?? 0) + 100, (box?.y ?? 0) + 100);
  await expect.poll(async () => (await state(page)).audio.playingMusic, { message: 'the home track plays', timeout: 15_000 }).toBe('music-title-screen');

  for (const part of ['/js/main.js', '/js/vendor/phaser.js', '/wasm/sim.wasm', '/fonts/exo2.woff2', '/assets/pickups/', '/audio/music/']) {
    expect(
      requested.some((url) => url.includes(part)),
      `the client asks for ${part}`,
    ).toBe(true);
  }
  expect(
    requested.filter((url) => !HASHED.test(url)),
    'every one by its hashed URL',
  ).toEqual([]);
});
