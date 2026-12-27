import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

/** How many sockets to /ws the page made. */
const sockets = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { gameSockets: number }).gameSockets);

test('a page held up for 6 s once its socket opens joins on that socket (#560)', async ({ page }) => {
  test.setTimeout(60_000);
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      problems.push(msg.text());
    }
  });
  page.on('pageerror', (err) => problems.push(err.message));
  await page.addInitScript(() => {
    const counter = window as unknown as { gameSockets: number };
    counter.gameSockets = 0;
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!String(url).endsWith('/ws')) {
          return;
        }
        counter.gameSockets++;
        if (counter.gameSockets > 1) {
          return;
        }
        // A slow phone, still busy: longer than the 5 s the server used to wait for the hello (#547).
        this.addEventListener(
          'open',
          () => {
            const until = performance.now() + 6000;
            while (performance.now() < until) {
              // Busy, as a page decoding its music is.
            }
          },
          { once: true },
        );
      }
    };
  });

  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online', null, { timeout: 40_000 });
  // Longer than the first reconnect wait, so a second socket would show.
  await page.waitForTimeout(1500);

  expect(await sockets(page), 'one socket: the first one joined').toBe(1);
  expect(await page.evaluate(() => window.voidmarch?.net.welcomes)).toBe(1);
  expect(problems).toEqual([]);
});
