import type { Page } from '@playwright/test';

import { expect, registerPlayer, signIn, test } from './fixtures.ts';
import { TRIES, aimAt, fitRockets, nearest, state } from './hunt.ts';

import type { CanvasBox } from '../src/debug.ts';
import { sectorName } from '../src/sim/sectors.ts';
import { JOIN_EVENT_WAIT_MS } from '../src/sim/tuning.ts';

/** E4's center in the world, beside home's sector. */
const E4 = { x: 1485, y: 857 };

/** Flies from wherever the ship is to the middle of E4, where its garrison is. */
async function flyInto(page: Page): Promise<void> {
  const target = E4;
  await page.keyboard.down('w');
  await expect
    .poll(async () => {
      const s = await state(page);
      await aimAt(page, s, target.x, target.y);

      return Math.hypot(target.x - s.ship.x, target.y - s.ship.y);
    })
    .toBeLessThan(500);
  await page.keyboard.up('w');
}

/** Waits until page's announcement banner shows text, polling often: a banner shows for 6 s. */
async function announced(page: Page, text: RegExp, timeout: number): Promise<void> {
  await expect.poll(async () => (await state(page)).missionBanner, { timeout, intervals: [100] }).toMatch(text);
}

/** Opens the full map, clicks the sector around the world point p, and closes it again. */
async function pickOnMap(page: Page, p: { x: number; y: number }): Promise<void> {
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  const { mapLayout } = await state(page);
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  await page.mouse.click((mapLayout.x + p.x * mapLayout.scale) / dpr, (mapLayout.y + p.y * mapLayout.scale) / dpr);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(false);
}

/** The status line of a cleared sector. */
const clearedLine = (sector: string): string => `Sector ${sector} · cleared`;

/** Well inside the rockets' seeking range (400 px), where they turn onto their target. */
const REACH = 300;

/**
 * Fires at the nearest enemy inside the sector until the sector reads
 * cleared, or the ship goes down, flying at it while it is out of reach: a
 * lone Support Ship roams out of rocket range (#246). Counting kills would
 * wait forever when the last one lands just before it starts.
 */
async function clear(page: Page, sector: string): Promise<'cleared' | 'down'> {
  let thrusting = false;
  await page.mouse.down();
  await expect
    .poll(
      async () => {
        const s = await state(page);
        const inSector = nearest({ ...s, enemies: s.enemies.filter((e) => sectorName(e.x, e.y) === sector) });
        const target = inSector ?? nearest(s);
        if (target !== undefined) {
          await aimAt(page, s, target.x, target.y);
        }
        const chase = inSector !== undefined && !s.downed && Math.hypot(inSector.x - s.ship.x, inSector.y - s.ship.y) > REACH;
        if (chase !== thrusting) {
          await (chase ? page.keyboard.down('w') : page.keyboard.up('w'));
          thrusting = chase;
        }

        return s.sector === clearedLine(sector) || s.downed;
      },
      { message: 'the sector is cleared, or the ship went down', timeout: 60_000, intervals: [100] },
    )
    .toBe(true);
  await page.keyboard.up('w');
  await page.mouse.up();

  return (await state(page)).downed ? 'down' : 'cleared';
}

// The e2e map gives E4 a garrison of 2. The short attack at the end takes E4 back, with that garrison.
test('destroying a sector\'s garrison clears it, and its clear gives this player a part', async ({ page, ownBrowser, baseURL }) => {
  // Clearing can take a few tries, a joiner waits 30 s of play, and the attack at the end runs 45 s.
  test.setTimeout(420_000);
  const sector = 'E4';
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  expect((await state(page)).sector).toBe('Sector D4 · home');
  expect((await state(page)).clearedSectors, `no one cleared ${sector} on this server before`).not.toContain(sector);
  // A squadron starts with a mission in ring 1 (#101).
  await expect.poll(async () => (await state(page)).mission).toMatch(/^[C-E][3-5]$/);
  // and it is announced in the middle of the screen, with the way to it.
  await expect.poll(async () => (await state(page)).missionBanner).toMatch(/^Your squadron's mission: clear sector [C-E][3-5]\nReward: /);
  await fitRockets(page);
  await flyInto(page);
  const cleared = clearedLine(sector);
  // The garrison comes out to meet the ship, and rams on the way in can clear it already (#195).
  const arrived = await state(page);
  expect(arrived.sector).toBe(arrived.clearedSectors.includes(sector) ? cleared : `Sector ${sector} · hostile`);

  for (let tries = 1; (await state(page)).sector !== cleared; tries++) {
    if ((await clear(page, sector)) === 'down') {
      expect(tries, 'went down five times before clearing the sector').toBeLessThan(TRIES);
      await expect.poll(async () => (await state(page)).canRespawn, { timeout: 10_000 }).toBe(true);
      await page.keyboard.press('h');
      await expect.poll(async () => (await state(page)).downed).toBe(false);
      await flyInto(page);
    }
  }
  expect((await state(page)).sector).toBe(cleared);
  expect((await state(page)).clearedSectors).toContain(sector);
  // The clear gave this player a part; the notice naming it can be gone already.
  const last = (await state(page)).lastClear;
  expect(last?.sector).toBe(sector);
  expect(last?.reward, 'the clear gave this player a part').toBeDefined();

  await test.step('a joiner with a mission of its own hears of an attack running after 30 s of play, its arrow too (#606, decision 8)', async () => {
    const context = await (await ownBrowser()).newContext({ baseURL: baseURL ?? '', viewport: { width: 480, height: 270 } });
    await signIn(context, await registerPlayer(context.request, `Ki${String(Date.now() % 100000)}`));
    const joiner = await context.newPage();
    try {
      // In the first frame the panel shows the attack, the edge arrows already know its new size (#606, after the review of #611).
      // A distress call shows an Alert row too, so the watch waits for this attack's line, and for a frame without it first.
      await page.evaluate((sec) => {
        const start = performance.now();
        let before = false;
        const alert = new Promise((resolve, reject) => {
          const tick = (): void => {
            const panel = document.querySelector('#hud-panel');
            const attack = [...(panel?.querySelectorAll('.k') ?? [])].some(
              (k) => k.textContent === 'Alert' && (k.nextElementSibling?.textContent ?? '').startsWith(`${sec} under attack`),
            );
            const r = panel?.getBoundingClientRect();
            if (performance.now() - start > 15_000) {
              reject(new Error(`no Alert row for the attack on ${sec} within 15 s`));
            } else if (attack && !before) {
              reject(new Error(`the attack on ${sec} showed before K was pressed`));
            } else if (attack && r !== undefined && r.width > 0) {
              const dpr = window.devicePixelRatio;
              const boxes = (window.voidmarch?.hudBoxes ?? []).map((b) => ({ x: b.x / dpr, y: b.y / dpr, width: b.width / dpr, height: b.height / dpr }));
              resolve({ panel: { x: r.left, y: r.top, width: r.width, height: r.height }, boxes });
            } else {
              before ||= !attack;
              requestAnimationFrame(tick);
            }
          };
          tick();
        });
        // Handled here too, so a wait given up before the spec asks for it is no unhandled error; asking still rejects.
        alert.catch(() => undefined);
        Object.defineProperty(window, 'alertLook', { value: alert, configurable: true });
      }, sector);
      // K on a development server sends an attack of the usual length at the cleared sector (#176); Shift+K below replaces it.
      await page.keyboard.press('k');
      await expect.poll(async () => (await state(page)).worldEvent).toMatch(new RegExp(`^${sector} under attack`));
      const { panel, boxes } = await page.evaluate(() => (window as unknown as { alertLook: Promise<{ panel: CanvasBox; boxes: CanvasBox[] }> }).alertLook);
      const same = (a: CanvasBox, b: CanvasBox): boolean => [a.x - b.x, a.y - b.y, a.width - b.width, a.height - b.height].every((d) => Math.abs(d) < 0.5);
      expect(
        boxes.some((b) => same(b, panel)),
        `the panel with the attack's Alert row, ${JSON.stringify(panel)}, is among what the arrows keep clear of: ${JSON.stringify(boxes)}`,
      ).toBe(true);
      await joiner.goto('/');
      await joiner.waitForFunction(() => window.voidmarch?.net.status === 'online');
      // A new squadron keeps a mission of its own, so the attack is not its mission.
      await expect.poll(async () => (await state(joiner)).squadronScreen).toBe(true);
      // Play starts as the screen closes, and the first frame after it may count a little from before: the click comes first.
      const playing = Date.now();
      await joiner.locator('#squadron-start').click();
      await expect.poll(async () => (await state(joiner)).squadronScreen).toBe(false);
      await expect.poll(async () => (await state(joiner)).mission).toMatch(/^[A-Z]\d$/);
      const mission = (await state(joiner)).mission ?? '';
      expect(mission).not.toBe(sector);
      // First only the mission: its arrow, and no news of the attack, though the panel names it.
      await expect.poll(async () => (await state(joiner)).edgeArrows).toEqual([`Mission ${mission}`]);
      expect((await state(joiner)).worldEvent).toMatch(new RegExp(`^${sector} under attack`));
      const attackNews = (b: string): boolean => b.startsWith(`Enemies attack sector ${sector}!`);
      expect((await state(joiner)).bannersShown.filter(attackNews), 'no news of the attack yet').toEqual([]);
      // After 30 s of play, the attack's arrow and its news come.
      await expect.poll(async () => (await state(joiner)).edgeArrows, { timeout: 90_000 }).toContain(`Attack ${sector}`);
      expect(Date.now() - playing, 'not before 30 s of play').toBeGreaterThanOrEqual(JOIN_EVENT_WAIT_MS);
      await expect.poll(async () => (await state(joiner)).bannersShown.filter(attackNews).length).toBe(1);
    } finally {
      await context.close();
    }
  });

  await test.step('an attack nobody fights takes it back, and a joiner sent to defend it hears only of the mission (#606); the squadron keeps the mission (#409)', async () => {
    // A second player, ready to join once the attack runs. The viewport is small, as two pages render WebGL in software in CI (#22).
    const context = await (await ownBrowser()).newContext({ baseURL: baseURL ?? '', viewport: { width: 480, height: 270 } });
    await signIn(context, await registerPlayer(context.request, `Jo${String(Date.now() % 100000)}`));
    const joiner = await context.newPage();
    try {
      // One load first, so the join during the attack comes from the cache and fits in its 45 s.
      await joiner.goto('/');
      await joiner.waitForFunction(() => window.voidmarch?.net.status === 'online');
      await joiner.goto('about:blank');

      // Shift+K on a development server sends a 45-second attack at the cleared sector (#102, #411):
      // the HUD counts it down and a banner says what to do.
      const underAttack = new RegExp(`^Enemies attack sector ${sector}!\\n`);
      const counting = new RegExp(`^${sector} under attack · 0:[0-4]\\d to save it$`);
      await page.keyboard.press('Shift+K');
      // The banner shows once, for 6 s, so its watch starts before the pick below.
      const sawAttack = announced(page, underAttack, 20_000);
      // Awaited below; this only keeps an early failure from going unhandled meanwhile.
      sawAttack.catch(() => undefined);
      await expect.poll(async () => (await state(page)).worldEvent).toMatch(counting);

      // The sector under attack can be picked on the full map, and the panel says to defend it (#409).
      await pickOnMap(page, E4);
      await expect.poll(async () => (await state(page)).mission).toBe(sector);
      await expect.poll(async () => (await state(page)).hud.panel).toContain(`Mission: Defend sector ${sector}`);
      const defend = new RegExp(`^Your squadron's mission: defend sector ${sector}\\n`);

      // The second player joins the squadron while the attack runs. Its mission is to defend
      // the sector, so its news is the only one, and the red arrow shows at once (#606).
      await Promise.all([
        (async () => {
          await sawAttack;
          await announced(page, defend, 20_000);
        })(),
        (async () => {
          await joiner.goto('/');
          await joiner.waitForFunction(() => window.voidmarch?.net.status === 'online');
          await expect.poll(async () => (await state(joiner)).worldEvent).toMatch(counting);
          await joiner.locator('#squadron-list .squadron', { hasText: (await state(page)).squadron }).getByRole('button', { name: 'Join' }).click();
          await announced(joiner, defend, 20_000);
          await expect.poll(async () => (await state(joiner)).edgeArrows).toEqual([`Attack ${sector}`]);
        })(),
      ]);
      expect((await state(joiner)).bannersShown.filter((b) => b.startsWith(`Enemies attack sector ${sector}!`)), 'no news of the attack for the joiner').toEqual([]);

      // Nobody fights it, so the sector falls, and both are told in the middle of the screen.
      const fallen = new RegExp(`^We lost sector ${sector}$`);
      await Promise.all([announced(page, fallen, 60_000), announced(joiner, fallen, 60_000)]);
      expect((await state(page)).clearedSectors).not.toContain(sector);
      // The mission stays, now to clear the sector again (#409).
      expect((await state(page)).mission).toBe(sector);
      await expect.poll(async () => (await state(page)).hud.panel).toContain(`Mission: Clear sector ${sector}`);
    } finally {
      await context.close();
    }
  });
});
