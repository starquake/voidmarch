import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { TRIES, aimAt, state } from './hunt.ts';
import { noticesShown, recordNotices } from './notices.ts';
import { atSpot, rescueStep } from './rescue.ts';

/** The most of a rescue's bar seen filled. */
let filled = 0;

/** The page's teleport count while the derelict rescued was last there: one that ran out of time teleports too. */
let teleports = 0;

/**
 * Flies beside the derelict and holds still there until this player rescued
 * it, and reports whether they did before the ship went down.
 */
async function rescue(page: Page): Promise<boolean> {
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
        filled = Math.max(filled, d.rescue);
        teleports = s.teleports;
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

test('hovering beside a derelict fills its rescue bar, docks it in the hangar and earns a respawn charge', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect.poll(async () => atSpot(await state(page)), { message: 'the map has a derelict' }).toBeDefined();
  expect((await state(page)).respawnCharges, 'a new player has no respawn charge').toBe(0);
  await recordNotices(page);

  for (let tries = 1; ; tries++) {
    if (await rescue(page)) {
      break;
    }
    expect(tries, 'went down five times before the rescue').toBeLessThan(TRIES);
    await expect.poll(async () => (await state(page)).canRespawn, { message: 'the downed ship can respawn', timeout: 10_000 }).toBe(true);
    await page.keyboard.press('h');
    await expect.poll(async () => (await state(page)).downed).toBe(false);
  }
  expect((await state(page)).rescues).toBe(1);
  expect(filled, 'the rescue bar filled on the way').toBeGreaterThan(0.5);
  // The ship still hovers at the spot, where a new derelict waits, so a second rescue can land too (#433).
  await expect.poll(async () => (await state(page)).respawnCharges, { message: 'the rescue earned a respawn charge' }).toBeGreaterThanOrEqual(1);
  await expect
    .poll(async () => (await noticesShown(page)).some((n) => n.includes('rescued a ship') && n.endsWith(' · respawn charge 1 of 3')), {
      message: 'the rescue notice names the charge',
    })
    .toBe(true);
  // The rescued derelict teleports away rather than vanishing (#190).
  await expect.poll(async () => (await state(page)).teleports, { message: 'the rescued derelict teleports' }).toBeGreaterThan(teleports);
  await expect.poll(async () => (await state(page)).departing, { message: 'the teleport is over' }).toBe(0);
});

test("the Frigate's derelict waits beside it, held by its fleet, drawn there as it's towed", async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  // Held, it's towed 160 px below the patrolling Frigate (#114, #121), and
  // drawn where it's towed to, not where it was first seen (#218). The
  // Frigate is drawn a moment in the past, so allow for a few pixels.
  let start: { x: number; y: number } | undefined;
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const f = s.enemies.find((e) => e.kind === 'frigate');
        if (f === undefined) {
          return false;
        }
        start ??= { x: f.x, y: f.y };
        const towed = Math.hypot(f.x - start.x, f.y - start.y) > 40;

        return towed && s.derelicts.some((d) => d.held && Math.hypot(d.x - f.x, d.y - (f.y + 160)) < 10);
      },
      { message: "the Frigate's derelict is drawn beside it, held, once the Frigate moved on" },
    )
    .toBe(true);
});
