import type { Page } from '@playwright/test';

import { expect } from './fixtures.ts';
import { rescueStep } from './rescue.ts';

import type { DebugState } from '../src/debug.ts';

/** Helpers for specs that fly out and shoot enemies down (#4, #77). */
export const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

/**
 * Watches every frame for ms and reports whether the ship thrust on any. A
 * screen's hold shows here: unlike the ship's position, a bump or the server
 * placing the ship can't change it.
 */
export const thrustSeen = (page: Page, ms: number): Promise<boolean> =>
  page.evaluate(async (duration) => {
    let seen = false;
    const end = performance.now() + duration;
    while (performance.now() < end) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      seen ||= window.voidmarch?.ship.thrusting === true;
    }

    return seen;
  }, ms);

/**
 * Waits until the local sim has run this many more fixed ticks (60 a second
 * of game time). Input sent before it has been through the game by then, so
 * a spec can check that a key did nothing without guessing at a time that is
 * too short on a slow runner and wasted on a fast one.
 */
export async function ticksPass(page: Page, ticks: number): Promise<void> {
  const from = await page.evaluate(() => window.voidmarch?.simTicks ?? 0);
  await page.waitForFunction((until) => (window.voidmarch?.simTicks ?? 0) >= until, from + ticks);
}

/** Goes down and respawns this many times at most before the hunt fails. */
export const TRIES = 5;

/**
 * Inside D5, the sector south of home, where the e2e map keeps a garrison
 * that never runs out (#99): home's sector ends at y 857.
 */
export const IN_D5 = 950;

/**
 * Points the mouse at a world position, from the ship at the screen center,
 * kept inside the viewport so the page sees the pointer.
 */
export async function aimAt(page: Page, s: DebugState, x: number, y: number): Promise<void> {
  const view = page.viewportSize() ?? { width: 640, height: 360 };
  const clamp = (v: number, max: number): number => Math.min(max - 1, Math.max(0, v));
  await page.mouse.move(
    clamp(view.width / 2 + (x - s.ship.x) * s.zoom, view.width),
    clamp(view.height / 2 + (y - s.ship.y) * s.zoom, view.height),
  );
}

/** The enemy nearest the ship, if any. */
export const nearest = (s: DebugState): DebugState['enemies'][number] | undefined =>
  s.enemies.reduce<DebugState['enemies'][number] | undefined>(
    (best, e) =>
      best === undefined || Math.hypot(e.x - s.ship.x, e.y - s.ship.y) < Math.hypot(best.x - s.ship.x, best.y - s.ship.y)
        ? e
        : best,
    undefined,
  );

/** Flies from wherever the ship is, down from the home planet, into D5 and its garrison. */
export async function flyOut(page: Page): Promise<void> {
  await page.keyboard.down('w');
  await expect
    .poll(async () => {
      const s = await state(page);
      await aimAt(page, s, s.ship.x, s.ship.y + 150);

      return s.ship.y;
    })
    .toBeGreaterThan(IN_D5);
  await page.keyboard.up('w');
}

/**
 * Cycles the weapon with the development key 1 until rockets are fitted. A
 * hunt that goes round again finds them fitted already, and one more press
 * would step past them (#96).
 */
export async function fitRockets(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const { weapon } = (await state(page)).loadout;
        if (weapon !== 'rockets') {
          await page.keyboard.press('1');
        }

        return weapon;
      },
      { message: 'rockets are fitted', intervals: [250] },
    )
    .toBe('rockets');
}

/**
 * Keeps the nearest enemy in the sights until one this player shot down is
 * gone, or the ship goes down. Chasing one strafing enemy at a slow runner's
 * frame rate can miss for good (#31).
 */
export async function hunt(page: Page): Promise<'shot' | 'down'> {
  const before = (await state(page)).enemiesDestroyed;
  const shot = (s: DebugState): boolean =>
    s.enemiesDestroyed > before && !s.enemies.some((e) => e.id === s.lastEnemyDestroyed);
  await page.mouse.down();
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const target = nearest(s);
        if (target !== undefined) {
          await aimAt(page, s, target.x, target.y);
        }

        return shot(s) || s.downed;
      },
      { message: 'an enemy this player shot down is gone', timeout: 45_000, intervals: [100] },
    )
    .toBe(true);
  await page.mouse.up();

  return shot(await state(page)) ? 'shot' : 'down';
}

/**
 * Flies out and shoots an enemy down with rockets: a Scout goes down in one
 * hit and a Fighter in two, where the auto cannon needs two and six (#73).
 * Out there the ship can go down before it hits anything (#47): then it
 * respawns at home and goes again.
 */
export async function shootOneDown(page: Page): Promise<void> {
  await fitRockets(page);
  for (let tries = 1; ; tries++) {
    await flyOut(page);
    await expect
      .poll(async () => (await state(page)).enemies.length, { message: 'an enemy shows up', timeout: 20_000 })
      .toBeGreaterThan(0);
    if ((await hunt(page)) === 'shot') {
      break;
    }
    expect(tries, 'went down five times without shooting an enemy down').toBeLessThan(TRIES);
    await expect.poll(async () => (await state(page)).canRespawn, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press('h');
    await expect.poll(async () => (await state(page)).downed).toBe(false);
  }
}

/** The pickups kills left: a part a ship dropped as it went down is its owner's (#413). */
export const killDrops = (s: DebugState): DebugState['pickups'] => s.pickups.filter((p) => p.owner === '');

/**
 * Flies at the nearest pickup until this player owns more than owned parts,
 * and reports whether they do; false when the ship goes down first. It keeps
 * thrusting: flying through a pickup collects it, and a ship left to coast can
 * stop just short of its reach (#84).
 */
export async function collectNearest(page: Page, owned: number): Promise<boolean> {
  await page.keyboard.down('w');
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const target = killDrops(s).reduce<(typeof s.pickups)[number] | undefined>(
          (best, p) =>
            best === undefined || Math.hypot(p.x - s.ship.x, p.y - s.ship.y) < Math.hypot(best.x - s.ship.x, best.y - s.ship.y)
              ? p
              : best,
          undefined,
        );
        if (target !== undefined) {
          await aimAt(page, s, target.x, target.y);
        }

        return Object.keys(s.unlocks).length > owned || s.downed;
      },
      { message: 'the part is unlocked, or the ship went down', timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
  await page.keyboard.up('w');

  return Object.keys((await state(page)).unlocks).length > owned;
}

/**
 * Shoots enemies down and collects a part they drop, until this player owns
 * more than owned parts. The E2E server sets DROP_CHANCE=1, so every kill
 * drops one (#77). Enemies keep shooting while the ship collects: going down
 * means going home and shooting down another.
 */
export async function collectAPart(page: Page, owned: number): Promise<void> {
  for (let tries = 1; ; tries++) {
    await shootOneDown(page);
    // A ship coasting over the kill can collect the part before this looks (#151).
    await expect
      .poll(
        async () => {
          const s = await state(page);

          return killDrops(s).length > 0 || Object.keys(s.unlocks).length > owned;
        },
        { message: 'a part drops, or is collected already' },
      )
      .toBe(true);
    if (await collectNearest(page, owned)) {
      break;
    }
    expect(tries, 'went down five times without collecting a part').toBeLessThan(TRIES);
    await expect.poll(async () => (await state(page)).canRespawn, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press('h');
    await expect.poll(async () => (await state(page)).downed).toBe(false);
  }
}

/**
 * Flies home and eases off inside the safe zone, so the ship comes to rest
 * there. Enemies can still shoot it down on the way: then it respawns, which
 * is at home too.
 */
export async function flyHome(page: Page): Promise<void> {
  let last = { x: Number.NaN, y: Number.NaN };
  await expect
    .poll(
      async () => {
        const s = await state(page);
        if (s.downed) {
          await page.keyboard.up('w');
          if (s.canRespawn) {
            await page.keyboard.press('h');
          }

          return false;
        }
        const far = Math.hypot(s.ship.x, s.ship.y) > HOME;
        await aimAt(page, s, 0, 0);
        await (far ? page.keyboard.down('w') : page.keyboard.up('w'));
        const still = Math.hypot(s.ship.x - last.x, s.ship.y - last.y) < 1;
        last = { x: s.ship.x, y: s.ship.y };

        return !far && still;
      },
      { message: 'the ship is home, at rest', timeout: 60_000, intervals: [100] },
    )
    .toBe(true);
  await page.keyboard.up('w');
}

/** Well inside the server's safe zone around the home planet (300). */
const HOME = 150;

/**
 * Takes the round shield, one charge all around, flies into D5 and parks
 * until enemy fire takes the ship down.
 */
export async function goDown(page: Page): Promise<void> {
  await page.keyboard.press('3');
  await page.keyboard.press('3');
  await expect.poll(async () => (await state(page)).loadout.shield).toBe('round');
  const view = page.viewportSize() ?? { width: 640, height: 360 };
  await page.mouse.move(view.width / 2, view.height - 10);
  await page.keyboard.down('w');
  await expect
    .poll(async () => {
      const s = await state(page);

      return s.ship.y;
    })
    .toBeGreaterThan(IN_D5);
  await page.keyboard.up('w');
  await expect
    .poll(async () => (await state(page)).downed, { message: 'enemy fire takes the ship down', timeout: 150_000 })
    .toBe(true);
}

/**
 * Flies beside the e2e map's derelict and holds still there until this
 * player rescued it, and reports whether they did before the ship went down.
 * seen gets each look at the derelict on the way.
 */
export async function rescue(page: Page, seen?: (s: DebugState, derelict: DebugState['derelicts'][number]) => void): Promise<boolean> {
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const step = rescueStep(s);
        if (step.kind !== 'fly') {
          await page.keyboard.up('w');

          return step.kind !== 'wait';
        }
        const d = step.derelict;
        seen?.(s, d);
        // Thrust toward a point 50 px short of it, and coast once there.
        const far = Math.hypot(d.x - 50 - s.ship.x, d.y - s.ship.y) > 30;
        await aimAt(page, s, d.x - 50, d.y);
        await (far ? page.keyboard.down('w') : page.keyboard.up('w'));

        return false;
      },
      { message: 'the derelict is rescued, or the ship went down', timeout: 60_000, intervals: [100] },
    )
    .toBe(true);
  await page.keyboard.up('w');

  return (await state(page)).rescues > 0;
}
