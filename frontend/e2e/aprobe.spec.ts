import type { Page } from '@playwright/test';

import { expect, fresh } from './fixtures.ts';

// A probe for #674, never to merge: does Firefox lose the press on the name screen's Play, and what reaches the page when it does?
fresh.use({ viewport: { width: 1280, height: 720 } });
fresh.skip(({ browserName }) => browserName !== 'firefox', 'the press was lost in Firefox');

/**
 * What each group of rounds changes, and how many rounds it has. The second
 * run lost none of 260 presses without Phaser's window.focus() at its start.
 * - game: the intro spec's own steps, with the enemies' sheets held.
 * - no focus call: the same, but window.focus() does nothing.
 * - blank with focus: a page with only a name field and a button, which calls window.focus() up to 120 ms before the press.
 */
const GROUPS = { game: 520, 'no focus call': 520, 'blank with focus': 260 };

type Group = keyof typeof GROUPS;

const BLANK = `<!doctype html><title>blank</title><form id="name-form"><label>Pick a name <input id="name" /></label><button>Play</button></form>
<div id="intro-basics" hidden>pressed</div>
<script>document.querySelector('form').onsubmit = (e) => { e.preventDefault(); document.querySelector('#intro-basics').hidden = false; };</script>`;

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
    for (const type of ['mousemove', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'pointercancel', 'mouseout', 'pointerout', 'resize', 'contextmenu', 'dragstart', 'click', 'submit', 'focus', 'blur', 'visibilitychange']) {
      window.addEventListener(
        type,
        (event) => {
          const at = event.target instanceof Element ? `${event.target.tagName}#${event.target.id}` : 'window';
          note(`${type} on ${at} trusted=${String(event.isTrusted)}`);
        },
        true,
      );
    }
    const focus = window.focus.bind(window);
    window.focus = () => {
      note('CALL window.focus()');
      focus();
    };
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
async function round(page: Page, group: Group, name: string): Promise<void> {
  await record(page);
  let held = 0;
  let registered = 0;
  page.on('request', (request) => {
    registered += request.url().endsWith('/api/players') ? 1 : 0;
  });
  if (group === 'no focus call') {
    await page.addInitScript(() => {
      window.focus = () => {
        (window as Probe).probe.note('CALL skipped');
      };
    });
  }
  if (group === 'blank with focus') {
    await page.route(/^http:\/\/[^/]+\/$/, (route) => route.fulfill({ contentType: 'text/html', body: BLANK }));
  } else {
    await page.route(/\/static\/assets\/(klaed|nairan|nautolan)\//, () => {
      held++;
    });
  }
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Newcomer');
  if (group === 'blank with focus') {
    await page.waitForTimeout(300 * Math.random());
    await page.evaluate((ms) => {
      setTimeout(() => {
        window.focus();
      }, ms);
    }, 120 * Math.random());
  }
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await play.click();
  const heldAtClick = held;
  const intro = page.locator('#intro-basics');
  const shown = await intro.waitFor({ state: 'visible', timeout: 10_000 }).then(
    () => true,
    () => false,
  );
  // When window.focus() was called and the input came, in each round, lost or not.
  const times = await page.evaluate(() => (window as Probe).probe.log.filter((l) => /CALL|mousemove|mousedown|mouseup/.test(l)).map((l) => l.split(' ').slice(0, 2).join(' ')));
  console.log(`TIMES ${name} ${shown ? 'ok' : 'lost'}: ${times.join(', ')}`);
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

const most = Math.max(...Object.values(GROUPS));
for (let i = 0; i < most; i++) {
  for (const group of Object.keys(GROUPS) as Group[]) {
    if (i < GROUPS[group]) {
      fresh(`${group} ${String(i)}`, async ({ page }) => {
        fresh.setTimeout(60_000);
        await round(page, group, `${group} ${String(i)}`);
      });
    }
  }
}
