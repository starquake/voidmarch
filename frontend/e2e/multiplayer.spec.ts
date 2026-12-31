import type { Browser, Page } from '@playwright/test';

import { expect, registerPlayer, signIn, test } from './fixtures.ts';

import type { DebugState } from '../src/debug.ts';
import { wrapAngle } from '../src/sim/math.ts';
import { SHIP_RADIUS } from '../src/sim/rules.gen.ts';

const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

/**
 * A registered player in the given browser, online. Two pages render
 * WebGL in software at once in CI, so each gets a small viewport, a quarter of
 * the pixels. Otherwise a slow runner drops to a few fps, and the sim, which
 * catches up at most a few ticks a frame, runs in slow motion (#22).
 */
async function player(browser: Browser, baseURL: string, name: string, query = ''): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: VIEWPORT });
  const token = await registerPlayer(context.request, name);
  await signIn(context, token);
  const page = await context.newPage();
  await page.goto(`/${query}`);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  return page;
}

const VIEWPORT = { width: 480, height: 270 };

test('two players see each other fly and shoot', async ({ browser, ownBrowser, baseURL }) => {
  // Two browsers in one test; the default 30 s is tight on a slow runner.
  test.setTimeout(90_000);
  const suffix = String(Date.now() % 100000);
  const sanne = await player(browser, baseURL ?? '', `Sanne${suffix}`, '?wire=json');
  const mo = await player(await ownBrowser(), baseURL ?? '', `Mo${suffix}`);
  // Close both when done: an open page keeps rendering WebGL through later specs (#22).
  try {
    // Mo sees Sanne by name, in a color.
    await expect
      .poll(async () => (await state(mo)).net.others.find((o) => o.name === `Sanne${suffix}`))
      .toMatchObject({ name: `Sanne${suffix}` });
    const before = (await state(mo)).net.others.find((o) => o.name === `Sanne${suffix}`);
    expect(before?.color).toBeGreaterThan(0);

    // Mo draws her 2 to 5 ticks in the past, following how late snapshots arrive (#232).
    await expect
      .poll(async () => {
        const { delayTicks, targetDelayTicks } = (await state(mo)).net;

        return delayTicks >= 2 && delayTicks <= 5 && targetDelayTicks >= 2 && targetDelayTicks <= 5;
      }, { message: 'the delay is within 2 to 5 ticks' })
      .toBe(true);

    // Sanne flies toward the mouse; Mo sees her ship move.
    await sanne.mouse.move(VIEWPORT.width / 2 + 150, VIEWPORT.height / 2);
    await sanne.keyboard.down('w');
    await expect
      .poll(async () => (await state(mo)).net.others.find((o) => o.name === `Sanne${suffix}`)?.x ?? 0)
      .toBeGreaterThan((before?.x ?? 0) + 20);
    await sanne.keyboard.up('w');

    // Sanne fires; her shots reach Mo's world. Counted as Sanne's, not Mo's total:
    // enemy bullets near home change that (#164).
    const sanneShots = async (): Promise<number> =>
      (await state(mo)).net.others.find((o) => o.name === `Sanne${suffix}`)?.shotsSeen ?? 0;
    const shotsBefore = await sanneShots();
    await sanne.mouse.down();
    await expect.poll(sanneShots, { message: "Mo sees Sanne's shots" }).toBeGreaterThan(shotsBefore);
    await sanne.mouse.up();

    // And Sanne sees Mo, over JSON.
    await expect
      .poll(async () => (await state(sanne)).net.others.some((o) => o.name === `Mo${suffix}`))
      .toBe(true);
  } finally {
    await sanne.context().close();
    await mo.context().close();
  }
});

/** What watchGap keeps on the page. */
interface GapWatch {
  closestGap: number;
}

/**
 * Watches, every frame, how close the page's ship comes to the ship named
 * `other`, as the page draws her. So the touch and the floor are checked on
 * every frame, not only when the test looks, which on a slow runner is a few
 * times a second, too seldom to catch the touch (#505).
 */
const watchGap = (page: Page, other: string): Promise<void> =>
  page.evaluate((name) => {
    const watch = window as unknown as GapWatch;
    watch.closestGap = Infinity;
    const look = (): void => {
      const s = window.voidmarch;
      const her = s?.net.others.find((o) => o.name === name);
      if (s !== undefined && her !== undefined) {
        watch.closestGap = Math.min(watch.closestGap, Math.hypot(s.ship.x - her.x, s.ship.y - her.y));
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, other);

/** The closest gap watchGap saw since it started. */
const closestGap = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as GapWatch).closestGap);

test('two ships flown into each other bump apart', async ({ browser, ownBrowser, baseURL }) => {
  test.setTimeout(90_000);
  const suffix = String(Date.now() % 100000);
  const sanneName = `Sanne${suffix}`;
  const sanne = await player(browser, baseURL ?? '', sanneName);
  // Ship-relative, so Mo flies along the line he aims along.
  const mo = await player(await ownBrowser(), baseURL ?? '', `Mo${suffix}`);
  // Each page pushes its own ship out of the other as it draws her, a few
  // ticks in the past, so Mo's page is where he touches her (#505).
  const toHer = async (): Promise<{ dx: number; dy: number; distance: number } | undefined> => {
    const s = await state(mo);
    const her = s.net.others.find((o) => o.name === sanneName);
    if (her === undefined) {
      return undefined;
    }
    const [dx, dy] = [her.x - s.ship.x, her.y - s.ship.y];

    return { dx, dy, distance: Math.hypot(dx, dy) };
  };
  const SHIPS_TOUCH = 2 * SHIP_RADIUS;
  try {
    // Mo spawns on the ring's next free spot, or on hers if the server has no state for her yet.
    await expect
      .poll(async () => (await toHer())?.distance ?? 0, { message: 'the two new ships part' })
      .toBeGreaterThanOrEqual(SHIPS_TOUCH - 1);

    expect((await state(mo)).controlMode).toBe('ship');
    // The join screen hides the canvas from the mouse; he leaves it by starting his own squadron.
    await expect
      .poll(async () => {
        const s = await state(mo);

        return s.squadronScreen || s.squadron !== '';
      })
      .toBe(true);
    if ((await state(mo)).squadronScreen) {
      await mo.locator('#squadron-start').click();
    }
    await expect.poll(async () => (await state(mo)).squadron, { message: 'Mo starts a squadron' }).not.toBe('');

    // Off center, he slides past her instead of pushing (#377), so he aims at her center on every look.
    const aimAtHer = async (): Promise<{ aim: number; distance: number }> => {
      const now = await toHer();
      if (now === undefined) {
        throw new Error('Mo no longer sees Sanne');
      }
      const [toX, toY] = [now.dx / now.distance, now.dy / now.distance];
      const reach = 0.9 * Math.min(VIEWPORT.width / 2 / Math.abs(toX), VIEWPORT.height / 2 / Math.abs(toY));
      await mo.mouse.move(VIEWPORT.width / 2 + toX * reach, VIEWPORT.height / 2 + toY * reach);

      return { aim: Math.atan2(toY, toX), distance: now.distance };
    };
    const { aim } = await aimAtHer();
    await expect
      .poll(async () => Math.abs(wrapAngle((await state(mo)).ship.angle - aim)), { message: 'Mo aims at her' })
      .toBeLessThan(0.02);

    // He backs away along that line, then flies straight into her.
    await mo.keyboard.down('s');
    await expect.poll(async () => (await aimAtHer()).distance).toBeGreaterThan(80);
    await mo.keyboard.up('s');
    await watchGap(mo, sanneName);
    await mo.keyboard.down('w');
    await expect
      .poll(
        async () => {
          await aimAtHer();

          return closestGap(mo);
        },
        { message: 'Mo flies into Sanne until the ships touch', intervals: [50] },
      )
      .toBeLessThanOrEqual(SHIPS_TOUCH + 1);
    // He keeps pushing for half a second of his game's time.
    const until = (await state(mo)).simTicks + 30;
    while ((await state(mo)).simTicks < until) {
      await aimAtHer();
    }
    await mo.keyboard.up('w');
    // His page pushes him out of her ship on every frame, so he never gets into it.
    expect(await closestGap(mo), 'the closest the ships came on his page, center to center').toBeGreaterThanOrEqual(
      SHIPS_TOUCH - 1,
    );
    // Friendly ships only push: neither counts a ram (#112).
    expect((await state(mo)).rams, 'rams Mo took or made').toBe(0);
    expect((await state(sanne)).rams, 'rams Sanne took or made').toBe(0);
  } finally {
    await sanne.context().close();
    await mo.context().close();
  }
});

test('without the server the game still plays', async ({ page }) => {
  await page.routeWebSocket('**/ws', (ws) => {
    void ws.close();
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');

  const before = await state(page);
  expect(before.net.status).not.toBe('online');
  await page.keyboard.down('d');
  await expect.poll(async () => (await state(page)).ship.x).not.toBe(before.ship.x);
  await page.keyboard.up('d');
  // Enemies come from the server, so offline there are none.
  expect((await state(page)).enemies).toEqual([]);
});
