import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { TRIES, aimAt, state } from './hunt.ts';

import type { DebugState } from '../src/debug.ts';

/** The e2e map's Battlecruiser, in C4, down and left of home (#94). */
const cruiser = (s: DebugState): DebugState['enemies'][number] | undefined => s.enemies.find((e) => e.kind === 'battlecruiser');

/** Outside its fire range, inside the boss bar's reach. */
const NEAR = 600;

/** Flies at the Battlecruiser until the ship is NEAR, and reports whether it got there before going down. */
async function closeIn(page: Page): Promise<boolean> {
  await page.keyboard.down('w');
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const c = cruiser(s);
        if (c !== undefined) {
          await aimAt(page, s, c.x, c.y);
        }

        return s.downed || (c !== undefined && Math.hypot(c.x - s.ship.x, c.y - s.ship.y) < NEAR);
      },
      { message: 'the ship closes in on the Battlecruiser', timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
  await page.keyboard.up('w');

  return !(await state(page)).downed;
}

test('the Battlecruiser is drawn from its sheets, and flying to it shows its health bar (#94)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  // Every boss is sent to everyone, so it shows from home.
  await expect.poll(async () => cruiser(await state(page))?.texture, { message: 'the map has a Battlecruiser, drawn' }).toBe('klaed-battlecruiser-base');
  expect((await state(page)).boss, 'no bar at home').toBeUndefined();

  for (let tries = 1; !(await closeIn(page)); tries++) {
    expect(tries, 'went down five times on the way').toBeLessThan(TRIES);
    await expect.poll(async () => (await state(page)).canRespawn, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press('h');
    await expect.poll(async () => (await state(page)).downed).toBe(false);
  }
  const near = await state(page);
  expect(near.boss?.name).toMatch(/^[A-Z' ]+ · KLA'ED BATTLECRUISER$/);
  expect(near.boss?.text).toMatch(/^\d+ \/ \d+$/);

  // Its captain talks (#417): a greeting, or a word about the ship that went down.
  const box = page.locator('#captain');
  await expect.poll(async () => (await state(page)).captainLines.length, { message: 'the captain talks', timeout: 30_000 }).toBeGreaterThan(0);
  const line = (await state(page)).captainLines[0] ?? '';
  const name = near.boss?.name.split(' · ')[0] ?? '';
  expect(line.toUpperCase().startsWith(`${name}, `), `${line} is said by ${name}`).toBe(true);
  // Seen here, or said and gone while the ship flew back.
  if (await box.isVisible()) {
    await expect.poll(async () => (await state(page)).captain?.letters, { message: 'the letters come' }).not.toBe(0);
  }
  await expect(box, 'the box goes after the line').toBeHidden({ timeout: 15_000 });
  expect((await state(page)).captainSyllables, 'the line is babbled').toBeGreaterThan(5);
});
