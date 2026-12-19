import type { Page } from '@playwright/test';

import { noticesSince } from '../src/net/noticelog.ts';

interface Recording {
  noticesFrom?: number;
}

/**
 * Starts recording each notice the page says. A new notice replaces the one
 * showing, even within one frame, and the server's own timers can send one at
 * any moment, such as a derelict coming back to its spot (#314), so a spec
 * checks that its notice was said rather than that it is the one showing now.
 */
export async function recordNotices(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as Recording).noticesFrom = window.voidmarch?.notices.said ?? 0;
  });
}

/** The notices the page said since recordNotices, in order. */
export async function noticesShown(page: Page): Promise<string[]> {
  const { log, from } = await page.evaluate(() => ({
    log: window.voidmarch?.notices ?? { said: 0, recent: [] },
    from: (window as Recording).noticesFrom ?? 0,
  }));

  return noticesSince(log, from);
}
