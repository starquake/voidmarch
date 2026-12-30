import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { collectAPart, state } from './hunt.ts';
import { MAP_HINT_AFTER_MS } from '../src/sim/tuning.ts';

/** What the browser saved about the hints (#410). */
const savedHints = (page: Page): Promise<unknown> => page.evaluate(() => JSON.parse(localStorage.getItem('voidmarch.hints') ?? 'null') as unknown);

/** Turns the hints on, with seen already seen, and plays again: the fixtures turn them off. */
async function hintsOn(page: Page, seen: string[] = []): Promise<void> {
  await page.evaluate((s) => {
    localStorage.setItem('voidmarch.hints', JSON.stringify({ on: true, seen: s }));
  }, seen);
  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
});

test('the map hint comes into play below the ship, goes when the map opens, and the Hints row brings it back (#410)', async ({ page }) => {
  test.setTimeout(90_000);
  await hintsOn(page);
  // The join's mission banner holds it back for a while too.
  await expect.poll(async () => (await state(page)).hint, { timeout: MAP_HINT_AFTER_MS + 25_000 }).toBe('Press M for the map of all sectors');
  const hint = page.locator('#hud-hints .hud-hint:not([hidden])');
  await expect(hint).toHaveCount(1);
  await expect(hint.locator('kbd')).toHaveText('M');
  const box = await hint.boundingBox();
  const viewport = page.viewportSize();
  expect(box, 'the hint is on the page').not.toBeNull();
  expect(viewport).not.toBeNull();
  if (box !== null && viewport !== null) {
    expect(box.y, 'below the ship, in the middle').toBeGreaterThan(viewport.height / 2);
  }

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  expect((await state(page)).hintsShown).toEqual(['map']);
  expect(await savedHints(page)).toEqual({ on: true, seen: ['map'] });

  await page.keyboard.press('F2');
  const row = page.locator('#settings-rows .settings-row', { hasText: 'Hints' });
  await expect(row).toHaveText('Hintson');
  await row.click();
  await expect(row).toHaveText('Hintsoff');
  expect(await savedHints(page)).toEqual({ on: false, seen: ['map'] });
  await row.click();
  await expect(row).toHaveText('Hintson');
  expect(await savedHints(page), 'on again, every hint shows once more').toEqual({ on: true, seen: [] });
});

const SLOT_KEYS: Readonly<Record<string, string>> = { weapon: '1', engine: '2', shield: '3' };

// The E2E server sets DROP_CHANCE=1, so every kill drops a part (#77).
test('a new part gets a callout above its slot, and its key takes it away (#410)', async ({ page }) => {
  test.setTimeout(420_000);
  // The hunt can take hits and meet downed ships: only the part's hints are left to show.
  await hintsOn(page, ['map', 'frontShield', 'revive']);
  await collectAPart(page, Object.keys((await state(page)).unlocks).length);

  const callout = /^New (weapon|engine|shield): .+\n(Press [123] or click here to switch\.)$/;
  await expect
    .poll(
      async () => {
        const s = await state(page);
        if (s.downed && s.canRespawn) {
          await page.keyboard.press('h');
        }

        return s.hint ?? '';
      },
      { message: 'the callout shows, once the ship is up', timeout: 30_000 },
    )
    .toMatch(callout);
  const kind = callout.exec((await state(page)).hint ?? '')?.[1] ?? '';
  await expect(page.locator(`#hud-hints .hud-callout[data-callout="${kind}"]`)).toBeVisible();
  await expect(page.locator('#hud-gauge .hud-slot.callout')).toHaveCount(1);
  await expect(page.locator(`#hud-gauge .hud-slot.callout[data-slot="${kind}"]`)).toHaveCount(1);

  await page.keyboard.press(SLOT_KEYS[kind] ?? '');
  await expect.poll(async () => (await state(page)).hint).toBeUndefined();
  await expect(page.locator('#hud-gauge .hud-slot.callout')).toHaveCount(0);
  const id = `new${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
  expect((await state(page)).hintsShown).toContain(id);
  expect(await savedHints(page)).toMatchObject({ on: true, seen: expect.arrayContaining([id]) });
});
