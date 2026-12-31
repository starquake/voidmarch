import type { Browser, Locator, Page } from '@playwright/test';

import { expect, registerPlayer, signIn, test } from './fixtures.ts';
import { state } from './hunt.ts';

/** What a squadmate's page tells the server about its ship, over what its own game says. */
interface Vitals {
  damage?: number;
  shield?: number;
  revive?: number;
  loadout?: { shield: string };
}

/** Another player's page, and the vitals its route writes into each state it sends. */
interface Other {
  page: Page;
  vitals: { current: Vitals | undefined };
  /** Sends a message of the client's own, in protobuf JSON, as if the page had. */
  send: (message: object) => void;
  close: () => Promise<void>;
}

/** Waits for the join screen or a squadron, then starts a new squadron or joins the one named. */
async function intoSquadron(page: Page, squadron: string | undefined): Promise<string> {
  await page.waitForFunction(() => window.voidmarch?.squadronScreen === true || window.voidmarch?.squadron !== '');
  if ((await state(page)).squadron === '') {
    if (squadron === undefined) {
      await page.locator('#squadron-start').click();
    } else {
      await page.locator('#squadron-list .squadron', { hasText: squadron }).getByRole('button', { name: 'Join' }).click();
    }
  }
  await expect.poll(async () => (await state(page)).squadron).not.toBe('');

  return (await state(page)).squadron;
}

/**
 * A registered player in a small window of their own, over JSON, in squadron
 * (a new one when undefined). Their hull, shield and revive as the others see
 * them are set by vitals, written into each state the page sends: the client
 * is trusted for its own ship, so this is what the others would get.
 */
async function other(browser: Browser, baseURL: string, name: string, squadron: string | undefined): Promise<Other> {
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 180 } });
  await signIn(context, await registerPlayer(context.request, name));
  const page = await context.newPage();
  const vitals: { current: Vitals | undefined } = { current: undefined };
  let toServer: ((message: string) => void) | undefined;
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    toServer = (message) => {
      server.send(message);
    };
    server.onMessage((message) => {
      ws.send(message);
    });
    ws.onMessage((message) => {
      const set = vitals.current;
      if (typeof message !== 'string' || set === undefined) {
        server.send(message);

        return;
      }
      const msg = JSON.parse(message) as { state?: { loadout?: object } & Record<string, unknown> };
      if (msg.state !== undefined) {
        const { loadout, ...rest } = set;
        Object.assign(msg.state, rest);
        if (loadout !== undefined) {
          msg.state.loadout = { ...msg.state.loadout, ...loadout };
        }
      }
      server.send(JSON.stringify(msg));
    });
  });
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await intoSquadron(page, squadron);

  return {
    page,
    vitals,
    send: (message) => {
      toServer?.(JSON.stringify(message));
    },
    close: () => context.close(),
  };
}

/** The card of the player named, on page. */
const cardOf = (page: Page, name: string): Locator => page.locator('#hud-cards .hud-card', { has: page.locator('.name', { hasText: name }) });

test('a squadmate gets a card that follows their hull, shield and revive, and a player in another squadron gets none (#526)', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const hullRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/mainship/hull-')) {
      hullRequests.push(request.url());
    }
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  const squadron = await intoSquadron(page, undefined);
  const booted = hullRequests.length;
  const suffix = String(Date.now() % 100000);
  const mate = await other(browser, baseURL ?? '', `Mate${suffix}`, squadron);
  const outsider = await other(browser, baseURL ?? '', `Out${suffix}`, undefined);
  try {
    expect((await state(outsider.page)).squadron).not.toBe(squadron);
    const card = cardOf(page, `Mate${suffix}`);
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-hull', '3');
    await expect(card).toHaveAttribute('data-portrait', 'fullHealth');
    await expect(card.locator('.pip.hull')).toHaveCount(3);
    // Their name and the portrait's frame in their own color.
    const color = (await state(page)).net.others.find((o) => o.name === `Mate${suffix}`)?.color ?? -1;
    const rgb = `rgb(${String(color >> 16)}, ${String((color >> 8) & 0xff)}, ${String(color & 0xff)})`;
    await expect(card.locator('.name')).toHaveCSS('color', rgb);
    await expect(card.locator('.portrait')).toHaveCSS('border-top-color', rgb);
    // The cards take no clicks or taps (decision 10).
    await expect(card).toHaveCSS('pointer-events', 'none');
    expect(await page.locator('#hud-panel').textContent(), 'the Squadron row names no players').not.toContain(`Mate${suffix}`);

    // The outsider is in the game, and has no card.
    await expect.poll(async () => (await state(page)).net.others.some((o) => o.name === `Out${suffix}`)).toBe(true);
    await expect(cardOf(page, `Out${suffix}`)).toHaveCount(0);
    expect((await state(page)).hud.cards).toHaveLength(1);

    await test.step('a hit takes a block, and the portrait shows the damage', async () => {
      mate.vitals.current = { damage: 1 };
      await expect(card).toHaveAttribute('data-hull', '2');
      await expect(card).toHaveAttribute('data-portrait', 'slightDamage');
      await expect(card.locator('.pip.hull.on')).toHaveCount(2);
    });

    await test.step('a one-block shield sits under the first hull block, as wide (decision 2)', async () => {
      mate.vitals.current = { damage: 1, shield: 1, loadout: { shield: 'SHIELD_ROUND' } };
      await expect(card.locator('.pip.shield')).toHaveCount(1);
      await expect(card).toHaveAttribute('data-shield', '1');
      const [hull, shield] = await Promise.all([card.locator('.pip.hull').first().boundingBox(), card.locator('.pip.shield').boundingBox()]);
      expect(shield?.x).toBeCloseTo(hull?.x ?? -1, 0);
      expect(shield?.width).toBeCloseTo(hull?.width ?? -1, 0);
      expect(shield?.y ?? 0).toBeGreaterThan(hull?.y ?? 0);
    });

    await test.step('down: gray, DOWN, and the revive bar', async () => {
      mate.vitals.current = { damage: 3, shield: 0, revive: 0.5 };
      await expect(card).toHaveClass(/\bdown\b/);
      await expect(card).toContainText('DOWN');
      await expect(card.locator('.pip')).toHaveCount(0);
      await expect(card.locator('.revive i')).toHaveAttribute('style', /width: 50%/);
      await expect(card.locator('.portrait img')).toHaveCSS('filter', /grayscale/);
    });

    expect(hullRequests.length, `no hull picture was fetched after the boot: ${hullRequests.slice(booted).join(', ')}`).toBe(booted);

    await test.step('the cards hide with the panel, on the full map and under a screen (decision 10)', async () => {
      await page.keyboard.press('m');
      await expect(card).toBeHidden();
      await page.keyboard.press('m');
      await expect(card).toBeVisible();
      await page.keyboard.press('F2');
      await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
      await expect(card).toBeHidden();
      await expect(page.locator('#hud-panel')).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(card).toBeVisible();
    });

    await test.step('a switch to another squadron takes the card away', async () => {
      mate.vitals.current = undefined;
      mate.send({ chooseSquadron: { name: '' } });
      await expect.poll(async () => (await state(mate.page)).squadron).not.toBe(squadron);
      await expect(card).toHaveCount(0);
    });
  } finally {
    await mate.close();
    await outsider.close();
  }
});

test("a squadmate's card goes when they leave (#526)", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  const squadron = await intoSquadron(page, undefined);
  const name = `Leaver${String(Date.now() % 100000)}`;
  const mate = await other(browser, baseURL ?? '', name, squadron);
  try {
    await expect(cardOf(page, name)).toBeVisible();
  } finally {
    await mate.close();
  }
  await expect(cardOf(page, name)).toHaveCount(0);
});

// With the CRT look the gauge moves up, onto the glass (#600); on these sizes the panel stays where it is.
for (const look of ['off', 'crt'] as const) {
  test(`on a phone-sized screen three squadmates fit, a downed one too, under a four-row panel and clear of the gauge, with the look ${look} (#526)`, async ({ browser, baseURL, browserName }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ baseURL: baseURL ?? '', viewport: { width: 667, height: 375 }, hasTouch: true });
    await signIn(context, await registerPlayer(context.request, 'Phone'), 'ship', 'on', look);
    const page = await context.newPage();
    // A home bar lifts the gauge (#549): only Chromium can set a safe area, through its DevTools protocol.
    const homeBar = browserName === 'chromium';
    const mates: Other[] = [];
    try {
      await page.goto('/?touch=1');
      await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
      const squadron = await intoSquadron(page, undefined);
      const suffix = String(Date.now() % 100000).padStart(5, '0');
      // The longest name there is, 16 characters (decision 11).
      for (const name of [`Captain Nau${suffix}`, `Bo${suffix}`, `Cy${suffix}`]) {
        mates.push(await other(browser, baseURL ?? '', name, squadron));
      }
      await expect(page.locator('#hud-cards .hud-card')).toHaveCount(3);
      const down = mates[1];
      if (down !== undefined) {
        down.vitals.current = { damage: 3, shield: 0, revive: 0.4 };
      }
      await expect(page.locator('#hud-cards .hud-card.down')).toHaveCount(1);
      // A world event's alert makes the panel a row taller (#102), as here,
      // unless an event on this worker's server already gave it one.
      await page.locator('#hud-panel').evaluate((panel) => {
        if (panel.querySelector('.alert') !== null) {
          return;
        }
        const label = document.createElement('span');
        label.className = 'k';
        label.textContent = 'Alert';
        const value = document.createElement('span');
        value.className = 'alert';
        // The longest alert line: an attack that began with nobody on lasts an hour.
        value.textContent = 'E4 under attack · 59:59 to save it';
        panel.append(label, value);
      });
      // An iPhone SE, a common Android phone, and an iPhone 12 mini with its home bar, held sideways.
      for (const viewport of [{ width: 667, height: 375 }, { width: 640, height: 360 }, ...(homeBar ? [{ width: 812, height: 375 }] : [])]) {
        if (viewport.width === 812) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right: 50, bottom: 21, left: 50 } });
          await expect(page.locator('#safe-area'), 'the page sees the home bar').toHaveCSS('padding-bottom', '21px');
        }
        await page.setViewportSize(viewport);
        const size = `${String(viewport.width)}x${String(viewport.height)}`;
        await expect(page.locator('#hud-panel .k')).toHaveCount(4);
        const [panel, first, last, gauge] = await Promise.all([
          page.locator('#hud-panel').boundingBox(),
          page.locator('#hud-cards .hud-card').first().boundingBox(),
          page.locator('#hud-cards .hud-card').last().boundingBox(),
          page.locator('#hud-gauge').boundingBox(),
        ]);
        // Where each part of the panel and the cards is, to show what grew when this fails.
        const layout = await page.locator('.hud-top').evaluate((top) =>
          [...top.querySelectorAll('#hud-panel > span, .hud-card, .hud-card > *, .hud-card .blocks > *')]
            .map((el) => {
              const box = el.getBoundingClientRect();

              return `${el.className || el.tagName} "${el.textContent.slice(0, 20)}" ${String(box.top)}+${String(box.height)}`;
            })
            .join('\n'),
        );
        expect(first?.y ?? 0, `${size}: under the panel\n${layout}`).toBeGreaterThanOrEqual((panel?.y ?? 0) + (panel?.height ?? 0));
        expect((last?.y ?? 0) + (last?.height ?? 0), `${size}: above the gauge\n${layout}`).toBeLessThanOrEqual(gauge?.y ?? 0);
        const cut = await page
          .locator('#hud-cards .hud-card .name')
          .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
        expect(cut, size).toEqual([]);
        const spilled = await page.locator('#hud-cards .hud-card').evaluateAll((cards) =>
          cards.flatMap((card) => {
            const box = card.getBoundingClientRect();

            return [...card.querySelectorAll('.name, .pip, .down-label, .revive')]
              .filter((el) => {
                const r = el.getBoundingClientRect();

                return r.top < box.top || r.bottom > box.bottom || r.right > box.right;
              })
              .map((el) => `${card.querySelector('.name')?.textContent ?? ''} ${el.className}`);
          }),
        );
        expect(spilled, `${size}: everything on a card is inside it`).toEqual([]);
      }
    } finally {
      for (const mate of mates) {
        await mate.close();
      }
      await context.close();
    }
  });
}
