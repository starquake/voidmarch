import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

/** Loads the game at path and waits until it is online, which comes after the boot's slow first frame (#471). */
async function play(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

const row = (page: Page, label: string): Locator => page.locator('#settings-rows .settings-row', { hasText: label });

/** The percent a volume row shows, 0 for off. */
async function shown(page: Page, label: string): Promise<number> {
  const text = (await row(page, label).textContent()) ?? '';
  const percent = /(\d+)%$/.exec(text)?.[1];

  return percent === undefined ? 0 : Number(percent);
}

/** Where on a slider's track fraction (0 to 1) of the way along is, and its middle height. */
async function along(slider: Locator, fraction: number): Promise<{ x: number; y: number }> {
  const box = await slider.boundingBox();
  if (box === null) {
    throw new Error('the slider is not shown');
  }

  return { x: box.x + box.width * fraction, y: box.y + box.height / 2 };
}

test('Sound and Music have sliders: a drag changes the volume as it moves, the arrows step 5%, and it is remembered (#438)', async ({ page }) => {
  test.setTimeout(60_000);
  await play(page);
  const audio = async () => (await state(page)).audio;
  await page.locator('#game canvas').click();
  await expect.poll(async () => (await audio()).playingMusic, { message: 'music starts' }).toMatch(/^music-/);
  await expect.poll(async () => (await audio()).musicVolume).toBeCloseTo(0.3);
  await expect.poll(async () => (await audio()).engineVolume, { message: 'the engine hums' }).toBeGreaterThan(0);

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const music = row(page, 'Music');
  const musicSlider = music.locator('input[type="range"]');
  await expect(musicSlider).toHaveValue('100');
  const musicBox = await music.boundingBox();
  const controlsBox = await row(page, 'Controls').boundingBox();
  expect(musicBox?.width, 'a volume row is as wide as a button row').toBeCloseTo(controlsBox?.width ?? 0, 0);
  expect(musicBox?.height, 'and as tall').toBeCloseTo(controlsBox?.height ?? 0, 0);

  await music.locator('.label').click();
  await expect(page.locator('#settings-rows .settings-row.selected'), 'a click beside the slider picks the row').toHaveText('Music100%');
  await expect(music, 'and changes nothing').toHaveText('Music100%');

  const start = await along(musicSlider, 0.98);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const middle = await along(musicSlider, 0.5);
  await page.mouse.move(middle.x, middle.y, { steps: 8 });
  await expect.poll(async () => await shown(page, 'Music'), { message: 'the row follows the drag' }).toBeLessThan(70);
  const half = await shown(page, 'Music');
  expect(half, 'about halfway').toBeGreaterThan(30);
  expect(half % 5, 'in steps of 5%').toBe(0);
  await expect.poll(async () => (await audio()).musicVolume, { message: 'the music follows the drag before the button is let go' }).toBeCloseTo((0.3 * half) / 100);

  const left = await along(musicSlider, -0.2);
  await page.mouse.move(left.x, left.y, { steps: 8 });
  await expect(music, 'past the left end is off').toHaveText('Musicoff');
  await expect.poll(async () => (await audio()).playingMusic, { message: 'off stops the music' }).toBeNull();
  const right = await along(musicSlider, 1.2);
  await page.mouse.move(right.x, right.y, { steps: 8 });
  await expect(music, 'past the right end is 100%').toHaveText('Music100%');
  await expect.poll(async () => (await audio()).playingMusic, { message: 'the music comes back' }).toMatch(/^music-/);
  await expect.poll(async () => (await audio()).musicVolume).toBeCloseTo(0.3);
  const third = await along(musicSlider, 0.3);
  await page.mouse.move(third.x, third.y, { steps: 8 });
  await expect.poll(async () => await shown(page, 'Music')).toBeLessThan(45);
  const dropped = await shown(page, 'Music');
  expect(dropped).toBeGreaterThan(15);
  await page.mouse.up();
  await expect(music, 'letting go keeps the volume').toHaveText(`Music${String(dropped)}%`);
  await expect(page.locator('#settings-rows .settings-row.selected'), 'the dragged row is picked').toHaveText(`Music${String(dropped)}%`);

  await page.keyboard.press('ArrowLeft');
  await expect(music, 'one arrow after a drag is one step').toHaveText(`Music${String(dropped - 5)}%`);
  await expect(musicSlider).toHaveValue(String(dropped - 5));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(music).toHaveText(`Music${String(dropped + 5)}%`);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#settings-rows .settings-row.selected'), 'down picks the next row').toHaveText('Controlsship-relative');
  await expect(music, 'and leaves the volume').toHaveText(`Music${String(dropped + 5)}%`);
  await expect(musicSlider).toHaveValue(String(dropped + 5));

  const soundSlider = row(page, 'Sound').locator('input[type="range"]');
  const soundStart = await along(soundSlider, 0.98);
  await page.mouse.move(soundStart.x, soundStart.y);
  await page.mouse.down();
  await expect(page.locator('#settings-rows .settings-row.selected'), 'pressing a slider picks its row').toHaveText(/^Sound/);
  const soundLeft = await along(soundSlider, -0.2);
  await page.mouse.move(soundLeft.x, soundLeft.y, { steps: 8 });
  await page.mouse.up();
  await expect(row(page, 'Sound')).toHaveText('Soundoff');
  await expect.poll(async () => (await audio()).engineVolume, { message: 'Sound off silences the engine' }).toBe(0);
  expect((await audio()).musicVolume, 'Sound leaves the music alone').toBeCloseTo((0.3 * (dropped + 5)) / 100);
  await expect(soundSlider, 'the pressed slider has the focus as the screen closes').toBeFocused();
  // The browser drops the focus from a hidden element only at its next redraw, so the check reads it in the same task as the Escape.
  const focusedAfterEscape = await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));

    const active = document.activeElement;

    return active !== null && active.closest('#settings-rows') !== null;
  });
  expect(focusedAfterEscape, 'closing the screen takes the focus off the slider').toBe(false);
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  // These keys scroll the screen, and Chromium can send a mouse press soon after to the page itself: none follows them.
  for (const key of ['End', 'ArrowRight', 'PageUp']) {
    await page.keyboard.press(key);
  }
  await ticksPass(page, 2);
  expect((await audio()).sound, 'the pressed slider takes no keys once the screen closes').toBe(0);

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await soundSlider.focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#settings-rows .settings-row.selected'), 'Tab onto a slider picks its row').toHaveText(`Music${String(dropped + 5)}%`);
  await page.keyboard.press('ArrowDown');
  for (const key of ['End', 'PageUp']) {
    await page.keyboard.press(key);
  }
  await expect(page.locator('#settings-rows .settings-row.selected')).toHaveText('Controlsship-relative');
  await expect(music, 'a slider no longer picked takes no keys').toHaveText(`Music${String(dropped + 5)}%`);

  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  expect(await audio()).toMatchObject({ sound: 0, music: dropped + 5 });
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await expect(row(page, 'Sound').locator('input[type="range"]')).toHaveValue('0');
  await expect(musicSlider).toHaveValue(String(dropped + 5));
  await expect(music).toHaveText(`Music${String(dropped + 5)}%`);
});

test('closing the settings with the button still held on a slider fires nothing (#438)', async ({ page }) => {
  await play(page);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const start = await along(row(page, 'Music').locator('input[type="range"]'), 0.98);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  const shots = (await state(page)).shotsFired;
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  await ticksPass(page, 10);
  expect((await state(page)).shotsFired, 'the held button fires nothing').toBe(shots);
  await page.mouse.up();
});

test('on touch a slider fills its row\'s height, and stays inside its row (#438)', async ({ page }) => {
  await play(page, '/?touch=1');
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const box = async (locator: Locator) => {
    const found = await locator.boundingBox();
    if (found === null) {
      throw new Error('not shown');
    }

    return found;
  };
  const controls = await box(row(page, 'Controls'));
  for (const label of ['Sound', 'Music']) {
    const own = await box(row(page, label));
    const slider = await box(row(page, label).locator('input[type="range"]'));
    expect(own.height, `${label}'s row is as tall as a button row`).toBeCloseTo(controls.height, 0);
    expect(slider.height, `${label}'s slider is as tall as its row inside the border`).toBeCloseTo(own.height - 2, 0);
    expect(slider.y, `${label}'s slider starts inside its row`).toBeGreaterThanOrEqual(own.y);
    expect(slider.y + slider.height, `${label}'s slider ends inside its row`).toBeLessThanOrEqual(own.y + own.height);
  }
  const music = await box(row(page, 'Music').locator('input[type="range"]'));
  expect(music.y + music.height, 'the Music slider ends above the Controls row').toBeLessThanOrEqual(controls.y);
});
