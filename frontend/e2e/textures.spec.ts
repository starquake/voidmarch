import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

/** Whether the browser offers WebGL, so Phaser.AUTO picks it: CI's headless Firefox draws on a canvas. */
const offersWebGL = (page: Page): Promise<boolean> => page.evaluate(() => document.createElement('canvas').getContext('webgl') !== null);

test('each stars layer holds one WebGL texture, none on a canvas (#260)', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');

  const each = (await offersWebGL(page)) ? 1 : 0;
  expect(await page.evaluate(() => window.voidmarch?.layerTextures)).toEqual([each, each]);
});
