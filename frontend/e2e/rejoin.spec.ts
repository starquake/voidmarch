import type { Page } from '@playwright/test';

import { expect, otherPlayer, test } from './fixtures.ts';
import { TRIES, flyHome, goDown, rescue, shootOneDown, state } from './hunt.ts';
import { atSpot } from './rescue.ts';

const rejoinPips = (page: Page): ReturnType<Page['locator']> => page.locator('#hud-gauge .hud-pips.rejoin .pip');
const rejoinOn = (page: Page): ReturnType<Page['locator']> => page.locator('#hud-gauge .hud-pips.rejoin .pip.on');
const kills = (page: Page): ReturnType<Page['locator']> => page.locator('#hud-gauge .hud-kills');

/** Your row's kills in the season table that Tab shows, or undefined without one. */
const tableKills = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => document.querySelector('#standings-down tr.you td:nth-child(2)')?.textContent ?? undefined);

test('a new player has three empty REJOIN blocks and no kills; a kill adds one, as the season table counts it (#525)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(rejoinPips(page)).toHaveCount(3);
  await expect(rejoinOn(page)).toHaveCount(0);
  await expect(kills(page)).toHaveText('0');

  await shootOneDown(page);
  // Counted on arrival, before the explosion plays: the server's season numbers come only every 10 s.
  await expect(kills(page), 'the kill shows in the gauge at once').not.toHaveText('0', { timeout: 1000 });

  await flyHome(page);
  await page.keyboard.down('Tab');
  try {
    await expect
      .poll(
        async () => {
          const [gauge, table] = [await kills(page).textContent(), await tableKills(page)];

          return gauge !== null && gauge !== '0' && gauge === table;
        },
        { message: 'the gauge shows the same kills as your row in the season table', timeout: 30_000 },
      )
      .toBe(true);
  } finally {
    await page.keyboard.up('Tab');
  }
});

test('a rescue fills a REJOIN block, and respawning beside a squadmate empties one (#525)', async ({ page, browser, baseURL }) => {
  test.setTimeout(420_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online' && window.voidmarch.squadron !== '');
  await expect.poll(async () => atSpot(await state(page)), { message: 'the map has a derelict' }).toBeDefined();
  await expect(rejoinOn(page)).toHaveCount(0);

  for (let tries = 1; ; tries++) {
    if (await rescue(page)) {
      break;
    }
    expect(tries, 'went down five times before the rescue').toBeLessThan(TRIES);
    await expect.poll(async () => (await state(page)).canRespawn, { message: 'the downed ship can respawn', timeout: 10_000 }).toBe(true);
    await page.keyboard.press('h');
    await expect.poll(async () => (await state(page)).downed).toBe(false);
  }
  // A second rescue can land at the spot, so the gauge follows the count, whatever it is.
  await expect.poll(async () => (await state(page)).respawnCharges, { message: 'the rescue earned a respawn charge' }).toBeGreaterThanOrEqual(1);
  await expect
    .poll(async () => (await rejoinOn(page).count()) === (await state(page)).respawnCharges, { message: 'a gold block per charge' })
    .toBe(true);

  // A squadmate joins and stays at home.
  const mo = await otherPlayer(browser, baseURL ?? '', `Mo${String(Date.now() % 100000)}`);
  try {
    const mine = (await state(page)).squadron;
    await expect.poll(async () => (await state(mo)).squadronScreen).toBe(true);
    await mo.locator('#squadron-list .squadron', { hasText: mine }).getByRole('button', { name: 'Join' }).click();
    await expect.poll(async () => (await state(mo)).squadron).toBe(mine);

    await goDown(page);
    await expect
      .poll(async () => (await state(page)).downPanel ?? '', { message: 'J offers a respawn beside Mo', timeout: 10_000 })
      .toContain('[J] respawn beside Mo');
    const before = (await state(page)).respawnCharges;
    await page.keyboard.press('j');
    await expect.poll(async () => (await state(page)).downed, { message: 'J respawned the ship' }).toBe(false);
    await expect.poll(() => rejoinOn(page).count(), { message: 'one gold block less' }).toBe(before - 1);
    await expect.poll(async () => (await state(page)).respawnCharges, { message: 'the server took one charge' }).toBe(before - 1);
  } finally {
    // An open page keeps rendering WebGL through later specs (#22).
    await mo.context().close();
  }
});
