import type { Page } from '@playwright/test';

import { expect, otherPlayer, test } from './fixtures.ts';
import { ticksPass } from './hunt.ts';

import type { DebugState } from '../src/debug.ts';

const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

test('a second player joins the first one\'s squadron from the screen', async ({ page, ownBrowser, baseURL }) => {
  test.setTimeout(90_000);
  // Alone, there's nothing to choose: the first player starts a squadron straight away.
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect.poll(async () => (await state(page)).squadron).not.toBe('');
  const squadron = (await state(page)).squadron;
  expect((await state(page)).squadronScreen).toBe(false);
  // A few shots, so the season has stats to show a joiner (#167).
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).shotsFired).toBeGreaterThan(0);
  await page.mouse.up();

  const mo = await otherPlayer(await ownBrowser(), baseURL ?? '', `Mo${String(Date.now() % 100000)}`);
  try {
    // The second player picks it on the join screen, under the season so far: Enter joins the picked one.
    await expect.poll(async () => (await state(mo)).squadronScreen).toBe(true);
    // What a squadron is, and what to pick when unsure (#606).
    await expect(mo.locator('#squadron-form .squadron-why')).toHaveText(
      'A squadron is a team of up to 4 players. You have the same mission and share the parts you find. You also bring each other back faster.',
    );
    await expect(mo.locator('#squadron-form .squadron-unsure')).toHaveText('Not sure? Join your friends. You can change later, when your ship is down.');
    await expect.poll(async () => (await state(mo)).standings.join, { message: 'the join screen shows the season so far' }).toBeGreaterThan(0);
    await mo.keyboard.press('Enter');
    await expect.poll(async () => (await state(mo)).squadron).toBe(squadron);
    await expect.poll(async () => (await state(mo)).squadronScreen).toBe(false);
  } finally {
    // An open page keeps rendering WebGL through later specs (#22).
    await mo.context().close();
  }
});

test('C does nothing while flying: switching squadrons is for the downed (#45)', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online' && window.voidmarch.squadron !== '');
  const first = await state(page);
  expect([first.downed, first.downPanel]).toEqual([false, undefined]);

  await page.keyboard.press('c');
  await ticksPass(page, 2);
  const after = await state(page);
  expect([after.squadronScreen, after.squadron]).toEqual([false, first.squadron]);
});
