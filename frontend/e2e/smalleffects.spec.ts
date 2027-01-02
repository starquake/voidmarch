import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { TRIES, aimAt, flyHome, flyOut, state, ticksPass } from './hunt.ts';
import { pickOption } from './settings.ts';

declare global {
  interface Window {
    /** Whether the red edge has shown, and the frames where it showed and the hull wasn't one hit from down, or the other way round (#605). */
    redEdgeSeen?: boolean;
    redEdgeWrong?: string[];
    /** The most trail flames a frame has shown since the spec last reset it. */
    mostFlames?: number;
  }
}

/** Watches every frame: whether the red edge shows exactly while one more hit takes the ship down, and the most trail flames shown. */
async function watchEffects(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const wrong: string[] = [];
    window.redEdgeWrong = wrong;
    window.redEdgeSeen = false;
    window.mostFlames = 0;
    const watch = (): void => {
      const s = window.voidmarch;
      if (s !== undefined) {
        const low = s.damage === 'damaged' && !s.downed;
        if (s.redEdge > 0 !== low) {
          wrong.push(`hull ${s.damage}, downed ${String(s.downed)}, red edge ${String(s.redEdge)}`);
        }
        window.redEdgeSeen ||= s.redEdge > 0;
        window.mostFlames = Math.max(window.mostFlames ?? 0, s.trailFlames);
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
}

test('the red edge shows with one hit left, even with Effects off, and goes when the hull heals (#605)', async ({ page }) => {
  // The hull heals a step 18 s after the last hit.
  test.setTimeout(420_000);
  await watchEffects(page);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  // A warning, so it doesn't follow Effects (decision 7).
  await pickOption(page, 'Effects', 'off');

  for (let tries = 1; ; tries++) {
    expect(tries, 'tried five times to get home with one hit left').toBeLessThanOrEqual(TRIES);
    await page.evaluate(() => {
      window.redEdgeSeen = false;
    });
    // Parked among the garrison until the red edge shows, or a hit worth two steps takes the ship down.
    await flyOut(page);
    await expect
      .poll(async () => (await page.evaluate(() => window.redEdgeSeen === true || (window.redEdgeWrong ?? []).length > 0)) || (await state(page)).downed, {
        message: 'the red edge shows, or the ship goes down',
        timeout: 150_000,
      })
      .toBe(true);
    expect(await page.evaluate(() => window.redEdgeWrong ?? []), 'frames where the red edge and the hull disagreed').toEqual([]);
    if (!(await state(page)).downed) {
      // A ship that goes down on the way home respawns whole, so it tries again.
      await flyHome(page);
      if ((await state(page)).damage === 'damaged') {
        break;
      }
    } else {
      await expect.poll(async () => (await state(page)).canRespawn, { timeout: 10_000 }).toBe(true);
      await page.keyboard.press('h');
      await expect.poll(async () => (await state(page)).downed).toBe(false);
    }
  }
  expect((await state(page)).redEdge, 'the red edge shows at home, one hit from down').toBeGreaterThan(0);

  await expect.poll(async () => (await state(page)).damage, { message: 'the hull heals a step', timeout: 60_000 }).toBe('slightDamage');
  expect((await state(page)).redEdge, 'the red edge is gone').toBe(0);
  expect(await page.evaluate(() => window.redEdgeWrong ?? []), 'frames where the red edge and the hull disagreed').toEqual([]);
});

/** Thrusts for a second, facing left, and returns the most trail flames a frame showed. */
async function thrust(page: Page): Promise<number> {
  await page.evaluate(() => {
    window.mostFlames = 0;
  });
  const s = await state(page);
  await aimAt(page, s, s.ship.x - 150, s.ship.y);
  await page.keyboard.down('w');
  await ticksPass(page, 60);
  await page.keyboard.up('w');

  return (await page.evaluate(() => window.mostFlames)) ?? 0;
}

test('with Effects off a thrusting ship leaves no trail, and with them on it does (#605)', async ({ page }) => {
  await watchEffects(page);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  await pickOption(page, 'Effects', 'off');
  expect((await state(page)).effects).toBe(false);
  expect(await thrust(page), 'flames shown with Effects off').toBe(0);

  await pickOption(page, 'Effects', 'on');
  expect((await state(page)).effects).toBe(true);
  expect(await thrust(page), 'flames shown with Effects on').toBeGreaterThan(0);
});

test.describe('with Effects on Auto', () => {
  test.use({ effects: 'game' });

  test('the trails go when Auto turns the effects off (#605, #601)', async ({ page }) => {
    // 10 seconds before Auto judges, 15 to judge, and maybe the resolution first.
    test.setTimeout(240_000);
    await watchEffects(page);
    // ?slow pretends a graphics card that runs the game at 30 frames a second, on a development server.
    await page.goto('/?slow=30');
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    await expect.poll(async () => (await state(page)).effects, 'Auto\'s effects, on a pretended graphics card').toBe(true);
    await expect.poll(async () => (await state(page)).effects, { message: 'Auto turns the effects off', timeout: 120_000 }).toBe(false);
    expect(await thrust(page), 'flames shown once Auto turned the effects off').toBe(0);
    expect((await state(page)).autoSteps.effects, 'Auto took the effects step').toBe(true);
  });
});
