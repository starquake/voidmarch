import type { Page } from '@playwright/test';

import { touchButtons, type ButtonRect } from '../src/sim/touch.ts';
import { expect, test } from './fixtures.ts';
import { IN_D5, state } from './hunt.ts';
import { tap, touch } from './touches.ts';

test.use({ hasTouch: true });

/** Flies into D5 on the left stick with the weakest shield, and waits there until enemy fire takes the ship down. */
async function goDownByTouch(page: Page): Promise<void> {
  await page.keyboard.press('3');
  await page.keyboard.press('3');
  await expect.poll(async () => (await state(page)).loadout.shield).toBe('round');
  const view = page.viewportSize() ?? { width: 640, height: 360 };
  const thumb = { x: view.width / 5, y: view.height * 0.6 };
  await touch(page, 'touchstart', 1, thumb.x, thumb.y);
  await touch(page, 'touchmove', 1, thumb.x, thumb.y + 80);
  await expect.poll(async () => (await state(page)).ship.y, { timeout: 60_000 }).toBeGreaterThan(IN_D5);
  await touch(page, 'touchend', 1, thumb.x, thumb.y + 80);
  await expect.poll(async () => (await state(page)).downed, { message: 'enemy fire takes the ship down', timeout: 150_000 }).toBe(true);
}

/** The buttons showing while down and alone on a page width by height, in CSS pixels. */
function downButtons(width: number, height: number): ButtonRect[] {
  return touchButtons({ width, height, dpr: 1, down: true, canRespawn: true, beside: undefined, charges: 0, squadron: true, fullscreen: false });
}

/** What the season's box covers or runs into on the page: the respawn buttons, the top left buttons, the ship or the page's edge. */
async function standingsCovers(page: Page): Promise<string[]> {
  const view = page.viewportSize() ?? { width: 640, height: 360 };
  const box = await page.locator('#standings-down').boundingBox();
  if (box === null) {
    return ['no box'];
  }
  const found: string[] = [];
  const at = `${String(view.width)}x${String(view.height)}`;
  for (const b of downButtons(view.width, view.height)) {
    const apart = box.x + box.width <= b.x || b.x + b.width <= box.x || box.y + box.height <= b.y || b.y + b.height <= box.y;
    if (!apart) {
      found.push(`${at}: over ${b.button}`);
    }
  }
  if (box.x <= view.width / 2 && box.x + box.width >= view.width / 2 && box.y <= view.height / 2 && box.y + box.height >= view.height / 2) {
    found.push(`${at}: over the ship`);
  }
  if (box.x < 0 || box.y < 0 || box.x + box.width > view.width || box.y + box.height > view.height) {
    found.push(`${at}: off the page`);
  }

  return found;
}

/** Fills the season's box to its six rows, the longest names there are, and says how the table runs past the box, if it does. */
async function fullTableCut(page: Page): Promise<string> {
  return page.locator('#standings-down').evaluate((box) => {
    const body = box.querySelector('tbody');
    const row = body?.querySelector('tr');
    if (body === null || row === null || row === undefined) {
      return 'no rows';
    }
    for (const name of ['Captain Nau12345', 'MMMMMMMMMMMMMMMM', 'Wwwwwwwwwwwwwwww', 'Bo12345', 'Cy12345'].slice(0, Math.max(0, 6 - body.rows.length))) {
      const copy = row.cloneNode(true) as HTMLTableRowElement;
      copy.className = '';
      const [who, kills, rate, kd] = copy.cells;
      if (who !== undefined && kills !== undefined && rate !== undefined && kd !== undefined) {
        who.textContent = name;
        kills.textContent = '999';
        rate.textContent = '100%';
        kd.textContent = '999 / 99';
      }
      body.prepend(copy);
    }

    return box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth
      ? `${String(box.scrollWidth)}x${String(box.scrollHeight)} in ${String(box.clientWidth)}x${String(box.clientHeight)}`
      : '';
  });
}

test('on touch, the season so far keeps clear of the respawn buttons, and they respawn when tapped (#549)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/?touch=1');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await goDownByTouch(page);
  await expect.poll(async () => (await state(page)).touchButtons, { timeout: 15_000 }).toContain('respawnHome');
  await expect(page.locator('#standings-down')).toBeVisible();

  // Phones held sideways, small to large, and a tablet.
  for (const [width, height] of [
    [640, 360],
    [667, 375],
    [844, 390],
    [1180, 820],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => standingsCovers(page), { message: `${String(width)}x${String(height)}` }).toEqual([]);
    expect(await fullTableCut(page), `${String(width)}x${String(height)}: six long rows fit`).toBe('');
  }

  const home = downButtons(1180, 820).find((b) => b.button === 'respawnHome');
  if (home === undefined) {
    throw new Error('no respawn button');
  }
  await tap(page, 2, home.x + home.width / 2, home.y + home.height / 2);
  await expect.poll(async () => (await state(page)).downed, { message: 'Respawn at home respawns' }).toBe(false);
  await expect(page.locator('#standings-down')).toBeHidden();
});
