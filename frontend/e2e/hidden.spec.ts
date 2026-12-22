import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { setHidden } from './visibility.ts';

import type { DebugState } from '../src/debug.ts';

const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

test('a hidden tab stays in the world, with its squadron', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online' && window.voidmarch.squadron !== '');
  const before = await state(page);

  // Longer than the server's 10 s silence limit: without the background tick,
  // the paused game would send nothing and the server would drop the player.
  await setHidden(page, true);
  await page.waitForTimeout(12_000);
  const hidden = await state(page);
  await setHidden(page, false);

  expect(hidden.net.status).toBe('online');
  const after = await state(page);
  // A drop would have closed the connection, and the reconnect brings a second welcome.
  expect(before.net.welcomes).toBe(1);
  expect(after.net.welcomes).toBe(1);
  expect(after.squadron).toBe(before.squadron);
});
