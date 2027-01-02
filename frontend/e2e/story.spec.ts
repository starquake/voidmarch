import type { Page } from '@playwright/test';

import { rescueNotice } from '../src/net/derelict.ts';
import { bossFellBanner } from '../src/net/frontier.ts';
import { MISSION_BANNER_MS } from '../src/sim/tuning.ts';
import { expect, fresh, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { coveredOnScreen } from './screens.ts';

const STORY = [
  'The Voidmarch is the last border of the known stars. Nobody wanted it, so you moved in.',
  "Then the Kla'ed, Nairan and Nautolan fleets noticed you.",
];

const COMPUTER = { width: 1280, height: 720 };
const PHONE = { width: 667, height: 375 };
/** The same phone with the browser's own bars, and with its keyboard open in a browser that gives the page the rest. */
const PHONE_WITH_BARS = { width: 667, height: 320 };
const PHONE_WITH_KEYBOARD = { width: 667, height: 180 };

/** How far the name screen's content runs past its box: what a player has to scroll to see. */
const scrolledAway = (page: Page): Promise<number> => page.locator('#name-form').evaluate((el) => el.scrollHeight - el.clientHeight);

for (const viewport of [COMPUTER, PHONE, PHONE_WITH_BARS]) {
  fresh.describe(`at ${String(viewport.width)}x${String(viewport.height)}`, () => {
    fresh.use({ viewport });

    fresh('the name screen tells the story, and all of it fits, an error and Play alone too (#656)', async ({ page }) => {
      await page.route('**/api/players', (route) => route.abort());
      await page.goto('/');
      await expect(page.locator('#name-form .name-story p')).toHaveText(STORY);
      await expect(page.getByLabel('Pick a name')).toBeFocused();
      expect(await coveredOnScreen(page)).toEqual([]);
      expect(await scrolledAway(page)).toBe(0);

      await page.getByLabel('Pick a name').fill('Joost');
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(page.getByRole('alert')).toHaveText("Can't reach the server. Try again, or play alone for now.");
      await expect(page.getByRole('button', { name: 'Play alone' })).toBeVisible();
      expect(await coveredOnScreen(page)).toEqual([]);
      expect(await scrolledAway(page)).toBe(0);
    });
  });
}

fresh('the name screen scrolls in the little room a phone\'s keyboard leaves, with the name in sight (#656)', async ({ page }) => {
  await page.setViewportSize(PHONE_WITH_KEYBOARD);
  await page.goto('/');
  await expect(page.getByLabel('Pick a name')).toBeFocused();
  await expect(page.getByLabel('Pick a name')).toBeInViewport({ ratio: 0.95 });
  expect(await coveredOnScreen(page), 'every part can be reached').toEqual([]);
});

/** Plays over JSON, and gives a way to send the page a server message of the spec's own. */
async function play(page: Page, touch: boolean): Promise<(message: object) => void> {
  let toPage: ((message: string) => void) | undefined;
  await page.routeWebSocket('**/ws', (ws) => {
    ws.connectToServer();
    toPage = (message) => {
      ws.send(message);
    };
  });
  await page.goto(touch ? '/?wire=json&touch=1' : '/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  return (message) => {
    toPage?.(JSON.stringify(message));
  };
}

/** Waits for text in the element selector finds, in full, and returns where it is, read in the frame it shows. */
async function boxOf(page: Page, selector: string, text: string): Promise<{ left: number; top: number; right: number; bottom: number }> {
  const found = await page.waitForFunction(
    ({ selector, text }) => {
      const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => !e.hidden && e.textContent === text);
      if (el === undefined) {
        return false;
      }
      const { left, top, right, bottom } = el.getBoundingClientRect();

      return { left, top, right, bottom };
    },
    { selector, text },
  );

  return (await found.jsonValue()) as { left: number; top: number; right: number; bottom: number };
}

/** How long the announcement shows text, in ms, timed in the page. */
function shownFor(page: Page, text: string): Promise<number> {
  return page.evaluate(
    (text) =>
      new Promise<number>((resolve) => {
        let from: number | undefined;
        const look = (now: number): void => {
          const shown = window.voidmarch?.missionBanner === text;
          if (shown) {
            from ??= now;
          }
          if (!shown && from !== undefined) {
            resolve(now - from);
          } else {
            requestAnimationFrame(look);
          }
        };
        requestAnimationFrame(look);
      }),
    text,
  );
}

const ROCKETS = { weapon: 'WEAPON_ROCKETS' };

for (const viewport of [COMPUTER, PHONE]) {
  test.describe(`at ${String(viewport.width)}x${String(viewport.height)}`, () => {
    // The game's own default effects, off in software WebGL: a frame costs half as much, and these tests look only at the page's texts (#654).
    test.use({ viewport, effects: 'game' });

    test('the news of a ring that opens introduces its fleet, above the ship, and stays long enough to read (#656)', async ({ page }) => {
      test.setTimeout(60_000);
      const send = await play(page, viewport === PHONE);
      const playerId = (await state(page)).net.playerId;
      for (const faction of ['klaed', 'nairan'] as const) {
        const text = bossFellBanner('dreadnought', faction, 'Mega Rockets').join('\n');
        const shown = shownFor(page, text);
        send({
          bossFell: {
            kind: 'ENEMY_KIND_DREADNOUGHT',
            faction: `ENEMY_FACTION_${faction.toUpperCase()}`,
            gains: [{ playerId, unlock: { part: ROCKETS, tier: 2 } }],
          },
        });
        const box = await boxOf(page, '#announcement', text);
        expect(box.left).toBeGreaterThan(0);
        expect(box.right).toBeLessThan(viewport.width);
        expect(box.bottom, 'the news ends above the ship').toBeLessThan(viewport.height / 2 - 30);
        expect(await shown).toBeGreaterThan(MISSION_BANNER_MS + 1000);
      }
    });

    test("a saved ship's thanks show under who saved it, clear of the news that comes with it (#656)", async ({ page }) => {
      test.setTimeout(60_000);
      const send = await play(page, viewport === PHONE);
      await page.waitForFunction(
        () => window.voidmarch !== undefined && window.voidmarch.bannersShown.length > 0 && window.voidmarch.missionBanner === undefined && document.querySelector('.hud-toast') === null,
      );
      const playerId = (await state(page)).net.playerId;
      send({ respawnCharges: { charges: 1 } });
      send({ derelictRescued: { derelictId: 999, playerId, tick: 605 } });
      send({ bossFell: { kind: 'ENEMY_KIND_BATTLECRUISER', faction: 'ENEMY_FACTION_KLAED' } });
      const news = await boxOf(page, '#announcement', bossFellBanner('battlecruiser', 'klaed', undefined).join('\n'));
      const notice = await boxOf(page, '.hud-toast', rescueNotice('Tester', 605, 1).text);
      expect(notice.top).toBeGreaterThanOrEqual(0);
      expect(notice.bottom).toBeLessThanOrEqual(news.top);
    });

    test('the victory screen has its line of the story under the title, and fits (#656)', async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto('/');
      await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
      await page.keyboard.press('y');
      await expect.poll(async () => (await state(page)).victoryScreen, { message: 'the victory screen opens' }).toBe(true);
      await expect(page.locator('#victory-form h2 + p')).toHaveText(
        'The march is quiet. The fleets went home to write angry letters. They will be back next season.',
      );
      expect(await coveredOnScreen(page)).toEqual([]);
    });
  });
}
