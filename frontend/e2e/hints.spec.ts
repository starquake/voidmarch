import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { collectAPart, state } from './hunt.ts';
import { MAP_HINT_AFTER_MS } from '../src/sim/tuning.ts';

/** What the browser saved about the hints (#410), the seen ones sorted. */
const savedHints = (page: Page): Promise<{ on: boolean; seen: string[] } | null> =>
  page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('voidmarch.hints') ?? 'null') as { on: boolean; seen: string[] } | null;

    return saved === null ? null : { on: saved.on, seen: [...saved.seen].sort() };
  });

/** Respawns a ship that went down, which holds the hints back, and returns the state. */
async function upAgain(page: Page): Promise<Awaited<ReturnType<typeof state>>> {
  const s = await state(page);
  if (s.downed && s.canRespawn) {
    await page.keyboard.press('h');
  }

  return s;
}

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
  // Earlier tests on this server leave parts and downed ships about: only the map's hint is left to show.
  await hintsOn(page, ['pickup', 'frontShield', 'revive']);
  const hint = page.locator('#hud-hints .hud-hint:not([hidden])');
  const viewport = page.viewportSize();
  // The join's mission banner holds it back for a while too, and so does another banner while it shows.
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const box = (await hint.count()) === 1 ? await hint.boundingBox() : null;

        return s.hint === 'Press M for the map of all sectors' && box !== null && viewport !== null && box.y > viewport.height / 2;
      },
      { message: 'the map hint shows below the ship, in the middle', timeout: MAP_HINT_AFTER_MS + 25_000 },
    )
    .toBe(true);
  await expect(hint.locator('kbd')).toHaveText('M');

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  expect((await state(page)).hintsShown).toEqual(['map']);
  const seen = ['frontShield', 'map', 'pickup', 'revive'];
  expect(await savedHints(page)).toEqual({ on: true, seen });

  await page.keyboard.press('F2');
  const row = page.locator('#settings-rows .settings-row', { hasText: 'Hints' });
  await expect(row).toHaveText('Hintson');
  await row.click();
  await expect(row).toHaveText('Hintsoff');
  expect(await savedHints(page)).toEqual({ on: false, seen });
  await row.click();
  await expect(row).toHaveText('Hintson');
  expect(await savedHints(page), 'on again, every hint shows once more').toEqual({ on: true, seen: [] });
});

const SLOT_KEYS: Readonly<Record<string, string>> = { weapon: '1', engine: '2', shield: '3' };

// The E2E server sets DROP_CHANCE=1, so every kill drops a part (#77).
test('a new part gets a callout above its slot, and a click on it opens the slot\'s list (#410)', async ({ page }) => {
  test.setTimeout(420_000);
  // The hunt can take hits and meet downed ships: only the part's hints are left to show.
  await hintsOn(page, ['map', 'frontShield', 'revive']);
  await collectAPart(page, Object.keys((await state(page)).unlocks).length);

  const callout = /^New (weapon|engine|shield): .+\n(Press [123] or click here to switch\.)$/;
  // A banner or going down holds it back, and hides it again while it lasts.
  let kind = '';
  await expect
    .poll(
      async () => {
        const hint = (await upAgain(page)).hint ?? '';
        kind = callout.exec(hint)?.[1] ?? '';
        const shown = kind !== '' && hint.includes(`Press ${SLOT_KEYS[kind] ?? ''} `) && (await page.locator(`#hud-hints .hud-callout[data-callout="${kind}"]:not([hidden])`).count()) === 1;
        const ringed = await page.locator('#hud-gauge .hud-slot.callout').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.slot));

        return shown && ringed.length === 1 && ringed[0] === kind;
      },
      { message: 'the callout shows above its slot, with its key, and the slot is ringed, once the ship is up', timeout: 30_000 },
    )
    .toBe(true);

  await page.locator(`#hud-hints .hud-callout[data-callout="${kind}"]`).click();
  await expect.poll(async () => (await state(page)).hint).toBeUndefined();
  await expect(page.locator('#hud-gauge .hud-drop'), 'the slot\'s list is open').toBeVisible();
  await expect(page.locator('#hud-gauge .hud-slot.callout')).toHaveCount(0);
  const id = `new${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
  expect((await state(page)).hintsShown).toContain(id);
  expect((await savedHints(page))?.seen).toContain(id);
});
