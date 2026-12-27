import { expect, test } from './fixtures.ts';

test('opening a part list fetches no icon during play: they load at boot (#555)', async ({ page }) => {
  const fetched: string[] = [];
  let playing = false;
  page.on('request', (request) => {
    if (playing && request.url().includes('/pickups/')) {
      fetched.push(new URL(request.url()).pathname);
    }
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  await expect(page.locator('#loading-strip')).toBeHidden();
  playing = true;
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  const drop = page.locator('#hud-gauge .hud-drop');
  for (const key of ['1', '2', '3']) {
    await page.keyboard.press(key);
    await expect(drop.locator('.option i').first(), `${key} shows its list`).toBeVisible();
    // The icons are CSS backgrounds: the browser asks for them once it draws the list.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  await page.locator('#hud-gauge [data-slot="weapon"]').click();
  await expect(drop).toBeVisible();
  await page.waitForTimeout(500);

  expect(fetched).toEqual([]);
});
