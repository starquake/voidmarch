import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { collectAPart, state } from './hunt.ts';
import { changeOption } from './settings.ts';
import { HINT_IDS } from '../src/sim/hints.ts';
import { HINT_BELOW_SHIP, MAP_HINT_AFTER_MS } from '../src/sim/tuning.ts';

/** What the browser saved about the hints (#410), the seen ones sorted. */
const savedHints = (page: Page): Promise<{ on: boolean; seen: string[] } | null> =>
  page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('voidmarch.hints') ?? 'null') as { on: boolean; seen: string[] } | null;

    return saved === null ? null : { on: saved.on, seen: [...saved.seen].sort() };
  });

/** How far the hint may sit from where it belongs below the ship, in CSS pixels: the camera eases after the ship. */
const BELOW_SHIP_SLACK = 12;

/** Respawns a ship that went down, which holds the hints back, and returns the state. */
async function upAgain(page: Page): Promise<Awaited<ReturnType<typeof state>>> {
  const s = await state(page);
  if (s.downed && s.canRespawn) {
    await page.keyboard.press('h');
  }

  return s;
}

/** Turns on only the hints in left, the others already seen, and plays again: the fixtures turn them off. */
async function hintsOn(page: Page, left: readonly string[]): Promise<void> {
  const seen = HINT_IDS.filter((id) => !left.includes(id));
  await page.evaluate((s) => {
    localStorage.setItem('voidmarch.hints', JSON.stringify({ on: true, seen: s }));
  }, seen);
  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

/** Loads the game and waits until it is online. */
async function play(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

test('the map hint comes into play below the ship, goes when the map opens, and the Hints row brings it back (#410)', async ({ page }) => {
  test.setTimeout(90_000);
  await play(page);
  // Earlier tests on this server leave parts and downed ships about: only the map's hint is left to show.
  await hintsOn(page, ['map']);
  const hint = page.locator('#hud-hints .hud-hint:not([hidden])');
  const canvas = await page.locator('#game canvas').boundingBox();
  const canvasPx = await page.evaluate(() => document.querySelector<HTMLCanvasElement>('#game canvas')?.width ?? 0);
  expect(canvas).not.toBeNull();
  const cssPerCanvasPx = (canvas?.width ?? 0) / canvasPx;
  // The join's mission banner holds it back for a while too, and so does another banner while it shows.
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const box = (await hint.count()) === 1 ? await hint.boundingBox() : null;
        if (s.hint !== 'Press M to open the map. You can choose another mission there.' || box === null || canvas === null) {
          return 'no hint';
        }
        const ship = { x: canvas.x + s.shipOnCanvas.x * cssPerCanvasPx, y: canvas.y + s.shipOnCanvas.y * cssPerCanvasPx };
        const below = HINT_BELOW_SHIP * s.zoom * cssPerCanvasPx;
        const across = Math.abs(box.x + box.width / 2 - ship.x);
        const down = box.y - ship.y;

        return across <= BELOW_SHIP_SLACK && Math.abs(down - below) <= BELOW_SHIP_SLACK ? 'below the ship' : `${String(Math.round(down))} px down, ${String(Math.round(across))} px across`;
      },
      { message: 'the map hint shows just below the ship', timeout: MAP_HINT_AFTER_MS + 25_000 },
    )
    .toBe('below the ship');
  await expect(hint.locator('kbd')).toHaveText('M');

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  expect((await state(page)).hintsShown).toEqual(['map']);
  const seen = [...HINT_IDS].sort();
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

test('the first hint comes right after the news of the mission, and points at the gold arrow (#606)', async ({ page }) => {
  // Two boots, 30 s each on a busy machine, and the news's 6 s.
  test.setTimeout(90_000);
  await play(page);
  await hintsOn(page, ['arrow']);
  const arrow = 'Follow the gold arrow to your mission.';
  await expect.poll(async () => (await state(page)).hint, { message: 'the gold arrow hint shows', timeout: 20_000 }).toBe(arrow);
  const s = await state(page);
  expect(s.missionBanner, 'never with the news').toBeUndefined();
  expect(s.bannersShown[0], 'the news of the mission came first').toMatch(/^Your squadron's mission: clear sector /);
  expect(s.edgeArrows, 'the arrow it means').toContain(`Mission ${s.mission ?? ''}`);
  await expect(page.locator('#hud-hints .hud-hint:not([hidden])')).toContainText(arrow);
  await expect(page.locator('#hud-hints .hud-hint:not([hidden]) i'), 'in capitals (#606, decision 31)').toHaveText('HINT');
});

const SLOT_KEYS: Readonly<Record<string, string>> = { weapon: '1', engine: '2', shield: '3' };

// The E2E server sets DROP_CHANCE=1, so every kill drops a part (#77).
test('a new part gets a callout above its slot, and a click on it opens the slot\'s list (#410)', async ({ page }) => {
  test.setTimeout(420_000);
  await play(page);
  // The hunt can take hits and meet downed ships: only the part's hints are left to show.
  await hintsOn(page, ['newWeapon', 'newEngine', 'newShield']);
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

  await expect(page.locator(`#hud-hints .hud-callout[data-callout="${kind}"] .line:not([hidden])`), 'the mouse is free, so a click may switch').toHaveText(
    `Press ${SLOT_KEYS[kind] ?? ''} or click here to switch.`,
  );
  await page.locator(`#hud-hints .hud-callout[data-callout="${kind}"]`).click();
  await expect.poll(async () => (await state(page)).hint).toBeUndefined();
  await expect(page.locator('#hud-gauge .hud-drop'), 'the slot\'s list is open').toBeVisible();
  await expect(page.locator('#hud-gauge .hud-slot.callout')).toHaveCount(0);
  const id = `new${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
  expect((await state(page)).hintsShown).toContain(id);
  expect((await savedHints(page))?.seen).toContain(id);
});

test('a callout offers a click only while the mouse is free, with both lines made at boot (#410)', async ({ page }) => {
  await play(page);
  const line = (kind: string, input: string) => page.locator(`#hud-hints .hud-callout[data-callout="${kind}"] .line[data-input="${input}"]`);
  const shows = async (input: string, other: string): Promise<void> => {
    for (const kind of Object.keys(SLOT_KEYS)) {
      await expect(line(kind, input)).not.toHaveAttribute('hidden');
      await expect(line(kind, other)).toHaveAttribute('hidden', '');
    }
  };
  for (const [kind, key] of Object.entries(SLOT_KEYS)) {
    await expect(line(kind, 'mouseFree')).toHaveText(`Press ${key} or click here to switch.`);
    await expect(line(kind, 'mouseKept'), 'kept in the window, a click fires').toHaveText(`Press ${key} to switch.`);
  }
  await expect(page.locator('#hud-hints .hud-callout').first(), 'above the gauge, with no home bar').toHaveCSS('bottom', '84px');
  // The fixtures set the mouse free.
  await shows('mouseFree', 'mouseKept');
  await changeOption(page, 'Mouse');
  await shows('mouseKept', 'mouseFree');
  await changeOption(page, 'Mouse');
  await shows('mouseFree', 'mouseKept');
});

test('a game that starts with the mouse kept in the window, the players\' default, shows the callout without the click (#410)', async ({ page }) => {
  // Saved before the game boots, so it boots once.
  await page.addInitScript(() => {
    localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock: true }));
  });
  await play(page);
  for (const [kind, key] of Object.entries(SLOT_KEYS)) {
    const callout = page.locator(`#hud-hints .hud-callout[data-callout="${kind}"]`);
    await expect(callout.locator('.line:not([hidden])')).toHaveText(`Press ${key} to switch.`);
    await expect(callout.locator('.line[data-input="mouseFree"]')).toHaveAttribute('hidden', '');
  }
});

for (const { name, viewport, touch } of [
  { name: 'a computer', viewport: { width: 1280, height: 720 }, touch: false },
  { name: 'a laptop', viewport: { width: 1366, height: 657 }, touch: false },
  { name: 'a phone held sideways', viewport: { width: 667, height: 375 }, touch: true },
]) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport, hasTouch: touch });

    test('every hint below the ship fits on the screen with each of its lines (#606, decision 33)', async ({ page }) => {
      await page.goto(touch ? '/?touch=1' : '/');
      await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
      // The boxes as the game made them at boot, each shown for a moment.
      const off = await page.locator('#hud-hints .hud-hint').evaluateAll((boxes) =>
        boxes.flatMap((el) => {
          const box = el as HTMLElement;
          const lines = [...box.querySelectorAll<HTMLElement>('.line')];
          const were = lines.map((line) => line.hidden);
          box.hidden = false;
          const out = lines.flatMap((line) => {
            for (const l of lines) {
              l.hidden = l !== line;
            }
            const r = box.getBoundingClientRect();
            const fits = r.width > 0 && r.left >= 8 && r.right <= window.innerWidth - 8 && r.bottom <= window.innerHeight - 8;

            return fits ? [] : [`${line.textContent}: ${String(Math.round(r.left))} to ${String(Math.round(r.right))}, down to ${String(Math.round(r.bottom))}`];
          });
          box.hidden = true;
          lines.forEach((line, i) => {
            line.hidden = were[i] ?? false;
          });

          return out;
        }),
      );
      expect(off).toEqual([]);
    });
  });
}
