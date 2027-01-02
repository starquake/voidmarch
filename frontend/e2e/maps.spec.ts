import type { Page } from '@playwright/test';

import type { CanvasBox, DebugState } from '../src/debug.ts';
import { SECTOR_NAMES, boxesMeet, sectorCenter, sectorRing } from '../src/sim/sectors.ts';
import { expect, test } from './fixtures.ts';
import { thrustSeen } from './hunt.ts';

const state = (page: Page): Promise<DebugState> =>
  page.evaluate(() => {
    if (window.voidmarch === undefined) {
      throw new Error('window.voidmarch is not published');
    }

    return structuredClone(window.voidmarch);
  });

/** D1's center in the world: ring 3, closed until the Dreadnought falls (#123). */
const D1 = { x: 0, y: -3 * Math.sqrt(3) * 990 };
/** E3's center: ring 1, up and right of home, which no spec clears. */
const E3 = { x: 1485, y: -(Math.sqrt(3) / 2) * 990 };

test('M opens the full map, the ship holds still under it, and a click sends the squadron', async ({ page }) => {
  const picked: string[] = [];
  page.on('websocket', (ws) => {
    ws.on('framesent', ({ payload }) => {
      if (typeof payload === 'string') {
        const sent = JSON.parse(payload) as { pickMission?: { sector: string } };
        if (sent.pickMission !== undefined) {
          picked.push(sent.pickMission.sector);
        }
      }
    });
  });
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect.poll(async () => (await state(page)).mission).toMatch(/^[A-G]\d$/);
  // Only home and ring 1 are open until the Kla'ed Dreadnought falls (#123).
  expect((await state(page)).openRings).toBe(1);

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await page.keyboard.down('w');
  expect(await thrustSeen(page, 500), 'the ship holds still under the map').toBe(false);
  await page.keyboard.up('w');

  const { mapLayout } = await state(page);
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const click = (p: { x: number; y: number }): Promise<void> =>
    page.mouse.click((mapLayout.x + p.x * mapLayout.scale) / dpr, (mapLayout.y + p.y * mapLayout.scale) / dpr);
  await click(D1);
  await click(E3);
  // Sent in order: a pick for D1 would come before the one for E3.
  await expect.poll(() => picked, { message: 'a closed sector can\'t be picked' }).toEqual(['E3']);
  await expect.poll(async () => (await state(page)).mission).toBe('E3');

  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
});

/** Taps the game's canvas at (x, y) in CSS pixels, as a finger does. */
const tap = async (page: Page, x: number, y: number): Promise<void> => {
  await page.evaluate(
    ([clientX, clientY]) => {
      const canvas = document.querySelector('#game canvas');
      if (canvas === null) {
        throw new Error('no canvas');
      }
      const t = new Touch({ identifier: 1, target: canvas, clientX, clientY });
      for (const kind of ['touchstart', 'touchend'] as const) {
        canvas.dispatchEvent(new TouchEvent(kind, { touches: kind === 'touchend' ? [] : [t], changedTouches: [t], cancelable: true, bubbles: true }));
      }
    },
    [x, y] as const,
  );
};

for (const { name, viewport, touch } of [
  { name: 'a computer', viewport: { width: 1280, height: 720 }, touch: false },
  { name: 'a phone held sideways', viewport: { width: 667, height: 375 }, touch: true },
]) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport, hasTouch: touch });

    test('the mission arrow and its label keep clear of the HUD, toward each sector around home (#606, after the test of #611)', async ({ page }) => {
      // A boot, waiting for the GPU to build the shaders (#471), then six missions picked on the map.
      test.setTimeout(120_000);
      await page.goto(touch ? '/?touch=1' : '/');
      await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
      await expect.poll(async () => (await state(page)).mission).toMatch(/^[A-G]\d$/);
      const dpr = await page.evaluate(() => window.devicePixelRatio);
      const toCss = (b: CanvasBox): CanvasBox => ({ x: b.x / dpr, y: b.y / dpr, width: b.width / dpr, height: b.height / dpr });
      /**
       * Starts watching, in the page, for the first frame with the map closed
       * and the arrow toward sector drawn: the frame the HUD comes back in,
       * where an arrow placed before the HUD was read would cover it. The gold
       * arrow, or the red one while that sector is under attack. It takes the
       * game's state and the page's HUD at that moment. Started before the
       * map closes, so the page can't close it first. It gives up after 15 s,
       * naming the sector, rather than wait out the test.
       */
      const watchFirstLook = (sector: string): Promise<void> =>
        page.evaluate((sec) => {
          const start = performance.now();
          const look = new Promise((resolve, reject) => {
            const tick = (): void => {
              const v = window.voidmarch;
              if (performance.now() - start > 15_000) {
                reject(new Error(`no arrow toward ${sec} with the map closed within 15 s`));
              } else if (v !== undefined && !v.mapOpen && v.edgeArrowBoxes.some((a) => a.text.endsWith(` ${sec}`))) {
                const pageHud = ['#hud-panel', '#hud-cards', '#hud-gauge'].flatMap((selector) => {
                  const r = document.querySelector(selector)?.getBoundingClientRect();

                  return r === undefined || r.width === 0 ? [] : [{ x: r.left, y: r.top, width: r.width, height: r.height }];
                });
                resolve({ s: structuredClone(v), pageHud });
              } else {
                requestAnimationFrame(tick);
              }
            };
            tick();
          });
          // Handled here too, so a look given up before the spec asks for it is no unhandled error; asking still rejects.
          look.catch(() => undefined);
          Object.defineProperty(window, 'firstLook', { value: look, configurable: true });
        }, sector);
      const firstLook = (): Promise<{ s: DebugState; pageHud: CanvasBox[] }> =>
        page.evaluate(() => (window as unknown as { firstLook: Promise<{ s: DebugState; pageHud: CanvasBox[] }> }).firstLook);
      const checked: string[] = [];
      let pageHudSeen = 0;
      for (const sector of SECTOR_NAMES.filter((n) => sectorRing(n) === 1)) {
        const before = await state(page);
        if (before.clearedSectors.includes(sector)) {
          // An earlier spec on this server cleared it, so it can't be the mission.
          continue;
        }
        if (before.mission === sector) {
          await watchFirstLook(sector);
        } else {
          await page.keyboard.press('m');
          await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
          const { mapLayout } = await state(page);
          const center = sectorCenter(sector) ?? { x: 0, y: 0 };
          const x = (mapLayout.x + center.x * mapLayout.scale) / dpr;
          const y = (mapLayout.y + center.y * mapLayout.scale) / dpr;
          await (touch ? tap(page, x, y) : page.mouse.click(x, y));
          await expect.poll(async () => (await state(page)).mission).toBe(sector);
          await watchFirstLook(sector);
          await page.keyboard.press('m');
        }
        const { s, pageHud } = await firstLook();
        pageHudSeen = Math.max(pageHudSeen, pageHud.length);
        const hud = [...pageHud, ...s.hudBoxes.map(toCss)];
        for (const arrow of s.edgeArrowBoxes) {
          const box = toCss(arrow.box);
          const met = hud.filter((b) => b.width > 0 && b.height > 0 && boxesMeet(box, b));
          expect(met, `${arrow.text} at ${JSON.stringify(box)}`).toEqual([]);
          expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, `${arrow.text} on the screen`).toBe(true);
        }
        checked.push(sector);
      }
      expect(checked.length, 'most of the sectors around home, in every direction from it').toBeGreaterThanOrEqual(4);
      expect(pageHudSeen, 'the panel and the part slots showed').toBeGreaterThanOrEqual(2);
      expect((await state(page)).touchButtons.length, 'the buttons were there to keep clear of').toBeGreaterThan(0);
    });
  });
}
