import type { Page, WebSocketRoute } from '@playwright/test';

import { ENEMY_FACTIONS, type EnemyFaction } from '../src/sim/enemies.ts';
import { frontierFactions } from '../src/sim/sectors.ts';
import { BOOT_FACTIONS, factionSheets } from '../src/sprites.ts';
import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

/** A faction's ship sheets, which load once its ring opens or one of its ships shows up (#237); not its bullets, which boot loads. */
const shipSheets = (faction: string): RegExp =>
  new RegExp(String.raw`\/static\/v\/[0-9a-f]+\/assets\/${faction}\/[a-z]+-(base|engine|weapons|destruction|shield)\.png$`);

const NAUTOLAN_SHIPS = shipSheets('nautolan');

/** The factions boot leaves for later. */
const LATER: EnemyFaction[] = ENEMY_FACTIONS.filter((f) => !BOOT_FACTIONS.includes(f));

/** An id no server enemy reaches, for the Scout the route adds. */
const FAKE_ID = 4_000_000_000;

/** What would show a texture gone wrong: an error, a failed request, or Phaser's word on a texture, frame or animation. */
function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || (msg.type() === 'warning' && /texture|frame|animation/i.test(msg.text()))) {
      problems.push(`console ${msg.type()}: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) {
      problems.push(`HTTP ${String(res.status())}: ${res.url()}`);
    }
  });

  return problems;
}

/** The later factions' ship sheets the page asked for, and those that arrived, by faction. */
interface Sheets {
  asked: Map<EnemyFaction, Set<string>>;
  arrived: Map<EnemyFaction, Set<string>>;
}

function watchSheets(page: Page): Sheets {
  const sheets: Sheets = { asked: new Map(), arrived: new Map() };
  const note = (into: Map<EnemyFaction, Set<string>>, url: string): void => {
    for (const faction of LATER) {
      if (shipSheets(faction).test(url)) {
        into.set(faction, (into.get(faction) ?? new Set()).add(url));
      }
    }
  };
  page.on('request', (request) => {
    note(sheets.asked, request.url());
  });
  page.on('response', (response) => {
    note(sheets.arrived, response.url());
  });

  return sheets;
}

/** The factions whose every ship sheet has arrived, and those asked for at all. */
const factionsIn = (sheets: Sheets): EnemyFaction[] => LATER.filter((f) => (sheets.arrived.get(f)?.size ?? 0) === factionSheets(f).length);
const factionsAsked = (sheets: Sheets): EnemyFaction[] => LATER.filter((f) => (sheets.asked.get(f)?.size ?? 0) > 0);

/** The world as a route makes it: the frontier the page hears, and a Nautolan Scout added at a place while one is set. */
interface Rewrite {
  frontier: { openRings: number; opened: string[] };
  scout: { x: number; y: number } | undefined;
  /** The page's side of the socket, once it is connected. */
  page?: WebSocketRoute;
}

/** Passes every frame between the page and the real server (JSON on the wire), with the frontier and the Scout as rewrite says. */
async function rewriteWorld(page: Page, rewrite: Rewrite): Promise<void> {
  await page.routeWebSocket('**/ws', (ws) => {
    rewrite.page = ws;
    const server = ws.connectToServer();
    ws.onMessage((message) => {
      server.send(message);
    });
    server.onMessage((message) => {
      if (typeof message !== 'string') {
        ws.send(message);

        return;
      }
      const msg = JSON.parse(message) as {
        welcome?: { frontier?: unknown };
        frontier?: unknown;
        snapshot?: { enemies?: unknown[] };
      };
      if (msg.welcome !== undefined) {
        msg.welcome.frontier = rewrite.frontier;
      }
      if (msg.frontier !== undefined) {
        msg.frontier = rewrite.frontier;
      }
      const at = rewrite.scout;
      if (msg.snapshot !== undefined && at !== undefined) {
        msg.snapshot.enemies = [
          ...(msg.snapshot.enemies ?? []),
          { enemyId: FAKE_ID, kind: 'ENEMY_KIND_SCOUT', faction: 'ENEMY_FACTION_NAUTOLAN', x: at.x, y: at.y },
        ];
      }
      ws.send(JSON.stringify(msg));
    });
  });
}

test("the E2E map's open rings draw, with exactly the sheets its frontier needs (#237)", async ({ page }) => {
  const problems = watchProblems(page);
  const sheets = watchSheets(page);
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  // The awake Dreadnought is a boss, so every page is sent it.
  await expect
    .poll(async () => (await state(page)).enemies.some((e) => e.kind === 'dreadnought'), { message: 'the Dreadnought is in the world' })
    .toBe(true);
  await expect
    .poll(async () => (await state(page)).enemies.filter((e) => !e.drawn).map((e) => `${e.faction} ${e.kind}`), { message: 'every enemy is drawn' })
    .toEqual([]);
  const s = await state(page);
  const needed = frontierFactions({ openRings: s.openRings, opened: new Set(s.openedSectors) }).filter((f) => LATER.includes(f));
  // The map's Dreadnought holds a ring-2 sector open on its own (or ring 2 is open once it falls), and ring 3 stays closed.
  expect(needed, 'the E2E map needs the Nairan, not the Nautolan').toEqual(['nairan']);
  await expect.poll(() => factionsIn(sheets), { message: 'the sheets the frontier needs are in' }).toEqual(needed);
  expect(factionsAsked(sheets), 'no other faction loads').toEqual(needed);
  expect(problems).toEqual([]);
});

test('a ship seen before its sheets is drawn once they arrive (#237)', async ({ page }) => {
  const problems = watchProblems(page);
  const sheets = watchSheets(page);
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(NAUTOLAN_SHIPS, async (route) => {
    await gate;
    await route.continue();
  });
  const rewrite: Rewrite = { frontier: { openRings: 1, opened: [] }, scout: undefined };
  await rewriteWorld(page, rewrite);
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  expect(factionsAsked(sheets), 'no Nautolan sheet before a Nautolan ship shows up').not.toContain('nautolan');

  const { ship } = await state(page);
  const asked = page.waitForRequest(NAUTOLAN_SHIPS);
  rewrite.scout = { x: ship.x + 250, y: ship.y };
  await asked;
  const scout = async (): Promise<boolean | undefined> => (await state(page)).enemies.find((e) => e.id === FAKE_ID)?.drawn;
  await expect.poll(scout, { message: 'the Scout is in the game, not drawn yet' }).toBe(false);

  release();
  await expect.poll(scout, { message: 'the Scout is drawn once its sheets are in' }).toBe(true);
  expect(problems).toEqual([]);

  // Logged, not asserted: the worst frame of the second every Nautolan sheet arrived in.
  await page.waitForTimeout(1000);
  const { worst } = (await state(page)).frameMs;
  const line = `worst frame ${worst.toFixed(1)} ms with the Nautolan sheets arriving`;
  test.info().annotations.push({ type: 'late load', description: line });
  console.log(`${test.info().project.name}: ${line}`);
});

test("a ring opening loads its faction's ships with none in sight (#237)", async ({ page }) => {
  const problems = watchProblems(page);
  const sheets = watchSheets(page);
  const rewrite: Rewrite = { frontier: { openRings: 1, opened: [] }, scout: undefined };
  await rewriteWorld(page, rewrite);
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  expect(factionsAsked(sheets), 'none while only ring 1 is open').toEqual([]);

  rewrite.frontier = { openRings: 3, opened: [] };
  rewrite.page?.send(JSON.stringify({ frontier: rewrite.frontier }));
  await expect.poll(async () => (await state(page)).openRings).toBe(3);
  await expect.poll(() => factionsIn(sheets), { message: 'every later faction loads' }).toEqual(LATER);
  expect((await state(page)).enemies.filter((e) => e.faction === 'nautolan'), 'with no Nautolan ship in sight').toEqual([]);

  // A Scout that shows up now is drawn at once, so the sheets are in the textures and not only downloaded.
  const { ship } = await state(page);
  rewrite.scout = { x: ship.x + 250, y: ship.y };
  await expect.poll(async () => (await state(page)).enemies.find((e) => e.id === FAKE_ID)?.drawn, { message: 'the Scout is drawn' }).toBe(true);
  expect(problems).toEqual([]);
});

test('a ship whose sheet failed to load is drawn once a retry brings it in (#237)', async ({ page }) => {
  let failed = 0;
  await page.route(shipSheets('nautolan'), async (route) => {
    if (failed === 0 && route.request().url().endsWith('/scout-base.png')) {
      failed++;
      await route.fulfill({ status: 500, body: 'try again' });

      return;
    }
    await route.continue();
  });
  const rewrite: Rewrite = { frontier: { openRings: 1, opened: [] }, scout: undefined };
  await rewriteWorld(page, rewrite);
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  const { ship } = await state(page);
  rewrite.scout = { x: ship.x + 250, y: ship.y };
  await expect.poll(() => failed, { message: 'the first ask for its sheet fails' }).toBe(1);
  // No other Nautolan ship comes and the frontier stays put, so only a retry can bring the sheet in.
  await expect
    .poll(async () => (await state(page)).enemies.find((e) => e.id === FAKE_ID)?.drawn, { message: 'the Scout is drawn after the retry', timeout: 10_000 })
    .toBe(true);
});
