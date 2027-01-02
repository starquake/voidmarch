import { expect, test } from './fixtures.ts';
import { shootOneDown, state, ticksPass } from './hunt.ts';
import { changeOption } from './settings.ts';

test('with Effects off, an enemy explodes as the pack draws it, with no pieces, waves or flashes (#604)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await changeOption(page, 'Effects');
  await expect.poll(async () => (await state(page)).effects).toBe(false);
  const destroyed = (await state(page)).enemiesDestroyed;

  await shootOneDown(page);
  await expect.poll(async () => (await state(page)).enemiesDestroyed).toBeGreaterThan(destroyed);
  await ticksPass(page, 10);

  const s = await state(page);
  expect(s.explosions, 'nothing drawn besides the pack').toMatchObject({ started: 0, pieces: 0, waves: 0, flashes: 0, chains: 0 });
});
