import { expect, test } from './fixtures.ts';
import { goDown, state } from './hunt.ts';
import { noticesShown, recordNotices } from './notices.ts';

import { PICKUP_BLINK_BEFORE } from '../src/sim/tuning.ts';

// The part a ship drops as it goes down (#413). Bringing it back is the hub
// tests': here nobody does, so the part is gone again before the next test.
test('going down drops a part above plain, named and pulsing, on both maps, and it blinks and is lost in time (#413)', async ({ page }) => {
  test.setTimeout(360_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online' && window.voidmarch.squadron !== '');
  // Every E2E player starts plain, and plain parts don't drop: I raises the weapon on a development server.
  await page.keyboard.press('i');
  await expect.poll(async () => (await state(page)).unlocks.autoCannon, { message: 'the auto cannon is Super' }).toBe(1);
  await recordNotices(page);

  await goDown(page);
  await expect
    .poll(async () => (await state(page)).droppedParts.map(({ label, pulsing, blinking }) => ({ label, pulsing, blinking })), {
      message: 'the part lies there, named and pulsing',
    })
    .toEqual([{ label: 'Tester', pulsing: true, blinking: false }]);
  const down = await state(page);
  expect(down.droppedParts[0]?.secondsLeft, 'more than its last 10 seconds left').toBeGreaterThan(PICKUP_BLINK_BEFORE);
  expect(down.unlocks.autoCannon, 'one tier lower at once').toBe(0);
  expect(down.pickups.map((p) => [p.part, p.owner !== ''])).toEqual([['autoCannon', true]]);
  expect(await noticesShown(page)).toContain('You dropped your Super Auto Cannon. Get it back within 1 minute');
  await expect.poll(async () => (await state(page)).droppedOnMap, { message: 'the maps mark it' }).toBe(1);

  let blinking: { blinking: boolean; secondsLeft: number } | undefined;
  await expect
    .poll(
      async () => {
        blinking = (await state(page)).droppedParts[0];

        return blinking?.blinking;
      },
      { message: 'it blinks in its last 10 seconds', timeout: 70_000, intervals: [500] },
    )
    .toBe(true);
  expect(blinking?.secondsLeft, 'no blink before its last 10 seconds').toBeLessThanOrEqual(PICKUP_BLINK_BEFORE);

  await expect
    .poll(async () => (await state(page)).droppedParts, { message: 'gone after its minute', timeout: 20_000 })
    .toEqual([]);
  await expect.poll(async () => noticesShown(page)).toContain('Your Auto Cannon is now plain');
  const after = await state(page);
  expect([after.unlocks.autoCannon, after.pickups.length]).toEqual([0, 0]);
  await expect.poll(async () => (await state(page)).droppedOnMap).toBe(0);
});
