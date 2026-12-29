import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state, ticksPass } from './hunt.ts';

/** The JSON frames the server sends, as far as the spec reads them. */
interface Frame {
  welcome?: { build?: string };
  batch?: { messages: Frame[] };
}

/** A build id no page carries. */
const NEWER = 'feedfacefeedface';

/** The banner before the reload, and the sessionStorage key that remembers the id (src/net/version.ts). */
const NOTICE = 'New version. Loading it now…';
const RELOADED_KEY = 'voidmarch.reloadedFor';

declare global {
  interface Window {
    /** Tells the spec each change of the announcement on a load: its text, or HIDDEN. */
    noteBanner?: (load: number, text: string) => Promise<void>;
  }
}

/** What the record holds when the announcement hides. */
const HIDDEN = '(hidden)';

/**
 * Records each change of the announcement, by load: the new version's shows
 * for 2 s just before the page goes, too briefly to catch from outside.
 */
async function recordBanners(page: Page): Promise<Map<number, string[]>> {
  const loads = new Map<number, string[]>();
  await page.exposeFunction('noteBanner', (load: number, text: string) => {
    loads.set(load, [...(loads.get(load) ?? []), text]);
  });
  await page.addInitScript((hidden) => {
    const load = performance.timeOrigin;
    document.addEventListener('DOMContentLoaded', () => {
      const banner = document.querySelector<HTMLElement>('#announcement');
      if (banner === null) {
        return;
      }
      new MutationObserver(() => {
        void window.noteBanner?.(load, banner.hidden ? hidden : banner.textContent);
      }).observe(banner, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
    });
  }, HIDDEN);

  return loads;
}

/** Passes every frame between the page and the real server, with each Welcome naming NEWER as the server's build. */
async function newerServer(page: Page): Promise<void> {
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      server.send(message);
    });
    server.onMessage((message) => {
      if (typeof message !== 'string') {
        ws.send(message);

        return;
      }
      const msg = JSON.parse(message) as Frame;
      const welcome = msg.welcome ?? msg.batch?.messages.find((m) => m.welcome !== undefined)?.welcome;
      if (welcome === undefined) {
        ws.send(message);

        return;
      }
      welcome.build = NEWER;
      ws.send(JSON.stringify(msg));
    });
  });
}

test('a page whose client the server no longer serves says so and reloads once, then plays on (#462)', async ({ page }) => {
  // Two boots, which are slow with software WebGL.
  test.setTimeout(120_000);
  await newerServer(page);
  const banners = await recordBanners(page);
  const notices = (): number => [...banners.values()].flat().filter((text) => text === NOTICE).length;
  let loads = 0;
  page.on('load', () => {
    loads++;
  });

  await page.goto('/?wire=json');
  await expect.poll(notices, { message: 'the banner says a new version is coming', timeout: 60_000 }).toBe(1);
  await expect.poll(() => loads, { message: 'the page reloads', timeout: 10_000 }).toBe(2);

  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  expect(await page.evaluate((key) => sessionStorage.getItem(key), RELOADED_KEY), 'the page remembers the id it reloaded for').toBe(NEWER);
  await page.evaluate(() => {
    document.body.dataset.reloaded = 'once';
  });
  // 180 ticks are 3 s of game time, longer than the banner shows before a reload.
  await ticksPass(page, 180);

  expect(loads, 'no second reload').toBe(2);
  expect(await page.evaluate(() => document.body.dataset.reloaded), 'the same page plays on').toBe('once');
  expect((await state(page)).net.status).toBe('online');
  const [first, ...later] = [...banners.values()];
  expect(first?.slice(first.indexOf(NOTICE)), 'nothing replaced or hid the notice before the reload').toEqual([NOTICE]);
  expect(later.flat(), 'the reloaded page shows no notice').not.toContain(NOTICE);
});
