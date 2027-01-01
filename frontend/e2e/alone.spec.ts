import { expect, fresh as test } from './fixtures.ts';
import { state } from './hunt.ts';

import { hintPlain, hintText } from '../src/sim/hints.ts';

test('playing alone, holding fire with the Big Space Gun brings its hint, and its first shot ends it (#606, decision 20)', async ({ page }) => {
  test.setTimeout(60_000);
  // Hints on, as for a new player; the specs turn them off by default (fixtures.ts).
  await page.addInitScript(() => {
    localStorage.setItem('voidmarch.hints', JSON.stringify({ on: true, seen: [] }));
  });
  // The server can't be reached, so the name screen offers to play alone.
  await page.route('**/api/players', (route) => route.abort());
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Solo');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.locator('#play-alone').click();
  const play = page.locator('#intro-play');
  await expect(play).toBeEnabled({ timeout: 30_000 });
  await play.click();
  await expect(page.locator('#intro-form')).toBeHidden();
  expect((await state(page)).net.status).toBe('offline');

  // Alone, 1 steps through every weapon.
  for (let i = 0; i < 20 && (await state(page)).loadout.weapon !== 'bigSpaceGun'; i++) {
    await page.keyboard.press('1');
  }
  expect((await state(page)).loadout.weapon).toBe('bigSpaceGun');
  // The part list blocks hints, and a click beside it would only close it.
  await page.keyboard.press('Escape');
  await expect(page.locator('#hud-gauge .hud-drop')).toHaveCount(0);
  const box = await page.locator('#game canvas').boundingBox();
  if (box === null) {
    throw new Error('canvas has no bounding box');
  }
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).hint).toBe(hintPlain(hintText('gun', 'mouseFree')));
  // Held, the gun shoots by itself 0.45 s into the charge, and a shot while the hint shows ends it once read (4 s), long before its 20 s.
  await expect.poll(async () => (await state(page)).hint, { timeout: 10_000 }).toBeUndefined();
  expect((await state(page)).shotsFired).toBeGreaterThan(0);
  await page.mouse.up();
});
