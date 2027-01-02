import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { changeOption } from './settings.ts';

/**
 * The captains' lines (#417) at moments that take a long fight: the page
 * plays over JSON, and the spec puts lines of its own between the server's.
 */
async function play(page: Page): Promise<(moment: string, over?: object) => void> {
  let say: ((message: string) => void) | undefined;
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    say = (message) => {
      ws.send(message);
    };
    server.onMessage((message) => {
      ws.send(message);
    });
    ws.onMessage((message) => {
      server.send(message);
    });
  });
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  return (moment, over) => {
    say?.(JSON.stringify({ captainSpoke: { enemyId: 4_000_000_000, kind: 'ENEMY_KIND_DREADNOUGHT', captain: 1, moment, line: 0, number: 1, playerName: 'Mo', downs: 2, ...over } }));
  };
}

test('a line waits for the news, and the victory screen for the last words (#417)', async ({ page }) => {
  test.setTimeout(90_000);
  const say = await play(page);
  await expect.poll(async () => (await state(page)).missionBanner, { message: 'the news of the first mission' }).toBeDefined();
  say('CAPTAIN_MOMENT_FALL');
  const early = await state(page);
  expect(early.missionBanner === undefined ? undefined : early.captain, 'no line over the news').toBeUndefined();
  await expect.poll(async () => (await state(page)).captain?.text, { timeout: 30_000 }).toBe('Tell nobody about this.');

  await page.keyboard.press('y');
  // The result comes back at once; the line shows for seconds more.
  await page.waitForTimeout(1500);
  const during = await state(page);
  expect(during.captain, 'the last words still show').toBeDefined();
  expect(during.victoryScreen, 'and the victory screen waits').toBe(false);
  await expect.poll(async () => (await state(page)).victoryScreen, { timeout: 15_000 }).toBe(true);
  expect((await state(page)).captain).toBeUndefined();
});

test('turning Boss taunts off ends a line, and no other comes (#417)', async ({ page }) => {
  test.setTimeout(90_000);
  const say = await play(page);
  await expect.poll(async () => (await state(page)).missionBanner).toBeDefined();
  await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
  say('CAPTAIN_MOMENT_DOWN');
  await expect.poll(async () => (await state(page)).captain).toBeDefined();

  await changeOption(page, 'Boss taunts');
  expect((await state(page)).captain, 'the line is gone').toBeUndefined();
  const { captainLines } = await state(page);
  say('CAPTAIN_MOMENT_FALL');
  await page.waitForTimeout(1500);
  expect((await state(page)).captainLines, 'and the next one does not show').toEqual(captainLines);
});

test('a name wider than the box breaks instead of running out of it (#417)', async ({ page }) => {
  test.setTimeout(90_000);
  const say = await play(page);
  await expect.poll(async () => (await state(page)).missionBanner).toBeDefined();
  await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
  // As narrow as it gets beside the down panel of a small window.
  await page.locator('#captain').evaluate((box) => {
    box.style.maxWidth = '150px';
  });
  say('CAPTAIN_MOMENT_AGAIN', { captain: 12, line: 3, playerName: 'W'.repeat(16) });
  await expect.poll(async () => (await state(page)).captain?.text).toContain('W'.repeat(16));
  await expect(page.locator('#captain')).toBeVisible();
  expect(await page.locator('.captain-words').evaluate((words) => words.scrollWidth - words.clientWidth)).toBeLessThanOrEqual(0);
});
