import type { Page } from '@playwright/test';

import { expect, registerPlayer, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { announcementCovered, clickThroughAnnouncement, hideAnnouncement, showAnnouncement } from './screens.ts';

import type { DebugState } from '../src/debug.ts';
import { gameSocketUrl } from '../src/net/early.ts';
import { missionBanner } from '../src/sim/sectors.ts';

// The game's own default, off in software WebGL: a frame costs half as much, and the spec looks only at the page's banner (#654).
test.use({ effects: 'game' });

// Every test boots a page, which builds its shaders in software: up to 43 s on a busy machine (#654).
test.describe.configure({ timeout: 60_000 });

/** The new squadron's mission is announced as the page comes online (#101). */
const MISSION = /^Your squadron's mission: clear sector /;

/** A mission's banner, as tall as the scene's, which the spec puts up over each screen once the scene's own has ended. */
const SHOWN = missionBanner('E4').join('\n');

/**
 * A player with a squadron of their own, as a bare connection: a second page
 * would build its shaders in software too, over half a minute on a busy
 * machine (#654).
 */
async function hostSquadron(baseURL: string, token: string): Promise<{ close: () => void }> {
  const socket = new WebSocket(gameSocketUrl(new URL(baseURL)));
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ hello: { token } }));
      socket.send(JSON.stringify({ chooseSquadron: {} }));
    });
    socket.addEventListener('message', ({ data }) => {
      if (String(data).includes('"squadronJoined"')) {
        resolve();
      }
    });
    socket.addEventListener('error', () => {
      reject(new Error('the host could not connect'));
    });
    socket.addEventListener('close', () => {
      reject(new Error('the host was disconnected'));
    });
  });
  // The server drops a player after 10 s of silence.
  const talk = setInterval(() => {
    socket.send('{}');
  }, 2000);

  return {
    close: () => {
      clearInterval(talk);
      socket.close();
    },
  };
}

/** What the banner showed, and the scene's banner, in the same frame. */
interface Shown {
  text: string;
  scene: string | undefined;
}

/**
 * Waits for an announcement and checks, in the frame it shows, that the
 * banner sits where the canvas one did, at the same size whatever the pixel
 * ratio. One shows for a few seconds, and on a busy runner a few round trips
 * to the page can outlast it.
 */
async function expectPlaced(page: Page): Promise<Shown> {
  const found = await page.waitForFunction(() => {
    const el = document.querySelector<HTMLElement>('#announcement');
    if (el === null || el.hidden) {
      return false;
    }
    const r = el.getBoundingClientRect();

    return {
      top: r.top,
      middle: (r.left + r.right) / 2,
      font: getComputedStyle(el).fontSize,
      width: window.innerWidth,
      height: window.innerHeight,
      text: el.textContent,
      scene: window.voidmarch?.missionBanner,
    };
  });
  const box = (await found.jsonValue()) as { top: number; middle: number; font: string; width: number; height: number } & Shown;
  expect(box.top).toBeCloseTo(box.height * 0.22, 0);
  expect(box.middle).toBeCloseTo(box.width / 2, 0);
  expect(box.font).toBe('14px');

  return { text: box.text, scene: box.scene };
}

/** The screens a key opens and closes, and the window width at which one of their controls, a button or a slider (#438), lies under the banner. */
const SCREENS: readonly { name: string; key: string; open: keyof DebugState; over: string; buttonAt?: number }[] = [
  { name: 'the settings', key: 'F2', open: 'settingsScreen', over: 'form#settings-form', buttonAt: 640 },
  { name: 'the intro', key: 'F1', open: 'introScreen', over: 'form#intro-form' },
  { name: 'the full map', key: 'm', open: 'mapOpen', over: 'canvas' },
];

for (const viewport of [
  { width: 640, height: 360 },
  { width: 1280, height: 720 },
]) {
  test.describe(`at ${String(viewport.width)}x${String(viewport.height)}`, () => {
    test.use({ viewport });

    test('an announcement shows over the HUD and each screen, and a click goes through it (#272)', async ({ page }) => {
      // After the boot, the mission's banner shows for 6 s, and each screen takes about ten steps: up to 57 s in all on a busy machine (#654).
      test.setTimeout(90_000);
      await page.goto('/');
      await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
      await test.step('the mission\'s own, over the HUD, in the page', async () => {
        const shown = await expectPlaced(page);
        expect(shown.text).toMatch(MISSION);
        expect(shown.text, "the scene's banner, in the page").toBe(shown.scene);
        const { covered, over } = await announcementCovered(page);
        expect(covered).toEqual([]);
        expect(over).toContain('canvas');
        await expect.poll(async () => (await state(page)).missionBanner, { timeout: 15_000 }).toBeUndefined();
        await expect(page.locator('#announcement')).toBeHidden();
      });

      // One page for every screen: the mission's banner is over by now, so the spec puts one up, which the scene leaves.
      for (const screen of SCREENS) {
        await test.step(`over ${screen.name}`, async () => {
          await page.keyboard.press(screen.key);
          await expect.poll(async () => (await state(page))[screen.open]).toBe(true);
          await showAnnouncement(page, SHOWN);
          const { covered, over, text } = await announcementCovered(page);
          expect(text).toBe(SHOWN);
          expect(covered).toEqual([]);
          expect(over).toContain(screen.over);
          const { under, reached } = await clickThroughAnnouncement(page);
          expect(under).not.toBe('div#announcement');
          if (screen.buttonAt === viewport.width) {
            expect(under).toMatch(/^(button|input)/);
          }
          expect(reached).toBe(under);
          await hideAnnouncement(page);
          await page.keyboard.press(screen.key);
          await expect.poll(async () => (await state(page))[screen.open]).toBe(false);
        });
      }
    });

    test('an announcement shows over the join screen, and a click goes through it (#272)', async ({ page, request, baseURL }) => {
      // The player meets the join screen, the host's squadron having room; no announcement reaches it there, as the E2E map has `noEvents`.
      const host = await hostSquadron(baseURL ?? '', await registerPlayer(request, 'Host'));
      await page.goto('/');
      await page.waitForFunction(() => window.voidmarch?.squadronScreen === true);
      await expect(page.locator('#squadron-list .squadron').first()).toBeVisible();
      await showAnnouncement(page);
      await expectPlaced(page);
      const { covered, over } = await announcementCovered(page);
      expect(covered).toEqual([]);
      expect(over).toContain('form#squadron-form');
      const { under, reached } = await clickThroughAnnouncement(page);
      expect(under).not.toBe('div#announcement');
      expect(reached).toBe(under);
      host.close();
    });
  });
}

test.describe('at twice the pixels', () => {
  test.use({ deviceScaleFactor: 2 });

  test('an announcement keeps its size and place (#272)', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);
    expect((await expectPlaced(page)).text).toMatch(MISSION);
  });
});

test('the turn-sideways message stays on top of an announcement', async ({ page }) => {
  // A touch screen held upright shows the message over the whole game; nothing can be played under it.
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto('/?touch=1');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(page.locator('#rotate-notice')).toBeVisible();
  await expect(page.locator('#rotate-notice')).toHaveText('Turn your device sideways to play.');
  await showAnnouncement(page);
  const topmost = await page.evaluate(() => {
    const banner = document.querySelector<HTMLElement>('#announcement');
    if (banner === null) {
      throw new Error('no announcement element');
    }
    // The banner lets the pointer through, so elementFromPoint would skip it; let it take the pointer while looking.
    banner.style.pointerEvents = 'auto';
    const r = banner.getBoundingClientRect();
    const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    banner.style.pointerEvents = '';

    return hit?.closest('#rotate-notice, #announcement')?.id ?? hit?.tagName ?? '';
  });
  expect(topmost).toBe('rotate-notice');
});
