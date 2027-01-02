import type { Browser, Page } from '@playwright/test';

import { expect, fresh, keepMouseFree, quietHints } from './fixtures.ts';

// A probe for #674, never to merge: does Firefox lose the press on the name screen's Play, and what reaches the page when it does?
fresh.use({ viewport: { width: 1280, height: 720 } });
fresh.skip(({ browserName }) => browserName !== 'firefox', 'the press was lost in Firefox');

/** Rounds on the worker's page, and rounds right after a page that played and closed. */
const PLAIN = 1100;
const AFTER_PLAY = 260;

type Probe = typeof window & { probe: { log: string[]; gaps: string[]; note: (what: string) => void } };

/** Records what reaches the page: each input event, and each time its main thread was busy for over 30 ms. */
async function record(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: string[] = [];
    const gaps: string[] = [];
    const now = (): number => Math.round(performance.now());
    const note = (what: string): void => {
      const active = document.activeElement;
      log.push(`${String(now())} ${what} hasFocus=${String(document.hasFocus())} ${document.visibilityState} active=${active?.id ?? ''}/${active?.tagName ?? ''}`);
    };
    Object.assign(window, { probe: { log, gaps, note } });
    for (const type of ['mousemove', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'pointercancel', 'click', 'submit', 'focus', 'blur', 'visibilitychange']) {
      window.addEventListener(
        type,
        (event) => {
          const at = event.target instanceof Element ? `${event.target.tagName}#${event.target.id}` : 'window';
          note(`${type} on ${at} trusted=${String(event.isTrusted)}`);
        },
        true,
      );
    }
    let last = performance.now();
    setInterval(() => {
      const t = performance.now();
      if (t - last > 30) {
        gaps.push(`${String(Math.round(last))}-${String(Math.round(t))}`);
      }
      last = t;
    }, 5);
  });
}

/** One name and Play with the enemies' sheets held, as the intro spec does it. */
async function round(page: Page, name: string): Promise<void> {
  await record(page);
  let held = 0;
  let registered = 0;
  page.on('request', (request) => {
    registered += request.url().endsWith('/api/players') ? 1 : 0;
  });
  await page.route(/\/static\/assets\/(klaed|nairan|nautolan)\//, () => {
    held++;
  });
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Newcomer');
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await play.click();
  const heldAtClick = held;
  const intro = page.locator('#intro-basics');
  const shown = await intro.waitFor({ state: 'visible', timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  if (shown) {
    return;
  }

  const look = (): Promise<string[]> =>
    page.evaluate(() => {
      const { log, gaps, note } = (window as Probe).probe;
      note('looked');
      const box = [...document.querySelectorAll('#name-form button')].find((b) => b.textContent === 'Play')?.getBoundingClientRect();
      const at = box === undefined ? null : document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);

      return [...log, `at the point: ${at?.tagName ?? ''}#${at?.id ?? ''}`, `hovered: ${String(document.querySelector('#name-form button:hover') !== null)}`, `busy: ${gaps.join(' ')}`];
    });
  const lines = [`PROBE ${name}: held ${String(heldAtClick)} at the click, ${String(held)} now, ${String(registered)} registrations`, ...(await look())];
  // Is it lost for good, or only that press?
  await play.click();
  const second = await intro.waitFor({ state: 'visible', timeout: 5000 }).then(
    () => true,
    () => false,
  );
  lines.push(`a second press worked: ${String(second)}`, ...(await look()));
  console.log(lines.join('\n  '));
  expect(shown, 'Play on the name screen').toBe(true);
}

/** Plays a game to the moment it is online, and closes it. */
async function playAndClose(browser: Browser, baseURL: string): Promise<void> {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  await keepMouseFree(context);
  await quietHints(context);
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Newcomer');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await context.close();
}

for (let i = 0; i < Math.max(PLAIN, AFTER_PLAY); i++) {
  if (i < AFTER_PLAY) {
    fresh(`after a played page ${String(i)}`, async ({ browser, baseURL }) => {
      fresh.setTimeout(90_000);
      await playAndClose(browser, baseURL ?? '');
      const context = await browser.newContext({ baseURL: baseURL ?? '', viewport: { width: 1280, height: 720 } });
      await keepMouseFree(context);
      await quietHints(context);
      await round(await context.newPage(), `after play ${String(i)}`);
      await context.close();
    });
  }
  if (i < PLAIN) {
    fresh(`plain ${String(i)}`, async ({ page }) => {
      fresh.setTimeout(60_000);
      await round(page, `plain ${String(i)}`);
    });
  }
}
