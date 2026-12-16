import type { Browser, Page } from '@playwright/test';

import { expect, registerPlayer, signIn, test } from './fixtures.ts';

import type { DebugState } from '../src/debug.ts';
import { wrapAngle } from '../src/sim/math.ts';

const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

/**
 * A registered player in their own browser context, online. Two pages render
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

test('two players see each other fly and shoot', async ({ browser, baseURL }) => {
  // Two browsers in one test; the default 30 s is tight on a slow runner.
  test.setTimeout(90_000);
  const suffix = String(Date.now() % 100000);
  const sanne = await player(browser, baseURL ?? '', `Sanne${suffix}`, '?wire=json');
  const mo = await player(browser, baseURL ?? '', `Mo${suffix}`);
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

test('two ships flown into each other bump apart', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const suffix = String(Date.now() % 100000);
  const sanne = await player(browser, baseURL ?? '', `Sanne${suffix}`);
  // Ship-relative, so Mo flies along the line he aims along.
  const mo = await player(browser, baseURL ?? '', `Mo${suffix}`);
  const apart = async (): Promise<{ dx: number; dy: number; distance: number; rams: number }> => {
    const [a, b] = await Promise.all([state(sanne), state(mo)]);
    const [dx, dy] = [b.ship.x - a.ship.x, b.ship.y - a.ship.y];

    return { dx, dy, distance: Math.hypot(dx, dy), rams: b.rams };
  };
  const SHIPS_TOUCH = 24;
  try {
    // Mo spawns on the ring's next free spot, or on hers if the server has no state for her yet.
    await expect
      .poll(async () => (await apart()).distance, { message: 'the two new ships part' })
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
    const aimAtHer = async (now: { dx: number; dy: number; distance: number }): Promise<number> => {
      const [toX, toY] = [-now.dx / now.distance, -now.dy / now.distance];
      const reach = 0.9 * Math.min(VIEWPORT.width / 2 / Math.abs(toX), VIEWPORT.height / 2 / Math.abs(toY));
      await mo.mouse.move(VIEWPORT.width / 2 + toX * reach, VIEWPORT.height / 2 + toY * reach);

      return Math.atan2(toY, toX);
    };
    const aim = await aimAtHer(await apart());
    await expect
      .poll(async () => Math.abs(wrapAngle((await state(mo)).ship.angle - aim)), { message: 'Mo aims at her' })
      .toBeLessThan(0.02);

    // He backs away along that line, then flies straight into her.
    await mo.keyboard.down('s');
    await expect
      .poll(async () => {
        const now = await apart();
        await aimAtHer(now);

        return now.distance;
      })
      .toBeGreaterThan(80);
    await mo.keyboard.up('s');
    await mo.keyboard.down('w');
    // He never flies through her: the ships stay out of each other while he pushes.
    let closest = Infinity;
    const track = async (): Promise<{ distance: number; rams: number }> => {
      const now = await apart();
      closest = Math.min(closest, now.distance);
      await aimAtHer(now);

      return now;
    };
    await expect
      .poll(
        async () => {
          const now = await track();

          return closest <= SHIPS_TOUCH + 4 && now.distance >= SHIPS_TOUCH - 1;
        },
        { message: 'Mo pushes into Sanne and stays out of her ship', intervals: [50] },
      )
      .toBe(true);
    // He keeps pushing for half a second of his game's time.
    const until = (await state(mo)).simTicks + 30;
    while ((await state(mo)).simTicks < until) {
      await track();
    }
    await mo.keyboard.up('w');
    expect(closest, 'the closest the ships came, center to center').toBeGreaterThan(SHIPS_TOUCH / 2);
    // Friendly ships only push: neither counts a ram (#112).
    expect((await apart()).rams, 'rams Mo took or made').toBe(0);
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
