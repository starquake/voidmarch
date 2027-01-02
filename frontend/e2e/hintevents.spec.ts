import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { aimAt, state, ticksPass } from './hunt.ts';
import { HINT_IDS, hintPlain, hintText, type HintId } from '../src/sim/hints.ts';
import { MAX_DAMAGE, TICK_RATE, WIRE_UNITS_PER_PIXEL } from '../src/sim/rules.gen.ts';
import { HINT_GAP_MS } from '../src/sim/tuning.ts';

/**
 * Hints during things the e2e map has none of, or only after a long fight:
 * the page plays over JSON, and the spec puts server messages of its own
 * between the real ones.
 */

// The game's own default, off in software WebGL: a frame costs about half as much, and the spec looks only at the hints' words (#681).
test.use({ effects: 'game' });

/** A server message in protobuf JSON, as far as these specs look into it. */
interface Message {
  batch?: { messages?: Message[] };
  welcome?: { spawnX?: number; spawnY?: number; frontier?: object; unlocks?: object[] };
  snapshot?: { seats?: object[]; derelicts?: object[]; enemyStatuses?: object[] };
  frontier?: object;
  [kind: string]: object | undefined;
}

/**
 * Plays over JSON with only the hints in left to show, each message from the
 * server changed first, and gives a way to send the page a message. With
 * joinDelayMs, the answer that the player is in a squadron, and all after
 * it, comes that much later, as over a slow link.
 */
async function play(page: Page, left: readonly HintId[], change: (message: Message) => void = () => undefined, joinDelayMs = 0): Promise<(message: Message) => void> {
  let toPage: ((message: string) => void) | undefined;
  const changeAll = (message: Message): void => {
    change(message);
    message.batch?.messages?.forEach(changeAll);
  };
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    let late = false;
    toPage = (message) => {
      ws.send(message);
    };
    server.onMessage((text) => {
      if (typeof text !== 'string') {
        ws.send(text);

        return;
      }
      const message = JSON.parse(text) as Message;
      changeAll(message);
      late ||= joinDelayMs > 0 && text.includes('"squadronJoined"');
      if (!late) {
        ws.send(JSON.stringify(message));

        return;
      }
      setTimeout(() => {
        ws.send(JSON.stringify(message));
      }, joinDelayMs);
    });
    ws.onMessage((message) => {
      server.send(message);
    });
  });
  await page.addInitScript(
    (seen) => {
      localStorage.setItem('voidmarch.hints', JSON.stringify({ on: true, seen }));
    },
    HINT_IDS.filter((id) => !left.includes(id)),
  );
  await page.goto('/?wire=json');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  return (message) => {
    toPage?.(JSON.stringify(message));
  };
}

/** The words of hint id for a player with keys and a free mouse, for its first or second step. */
const words = (id: HintId, secondStep = false): string => hintPlain(hintText(id, 'mouseFree', '', secondStep));

/** Waits until the page shows hint, or none. */
const showsHint = (page: Page, hint: string | undefined, message: string): Promise<void> =>
  expect.poll(async () => (await state(page)).hint, { message, timeout: 30_000 }).toBe(hint);

/** Lets the game run for a second, in which a hint that should go would go. */
const aSecond = (page: Page): Promise<void> => ticksPass(page, TICK_RATE);

test('no hint sends the player to the gold arrow while an attack runs, and the news of an attack replaces it (#606, decision 32)', async ({ page }) => {
  // Four pieces of news at 6 s each, and a boot.
  test.setTimeout(120_000);
  const send = await play(page, ['arrow']);
  await expect.poll(async () => (await state(page)).mission).toMatch(/^[A-G]\d$/);
  const sector = (await state(page)).mission === 'C3' ? 'E3' : 'C3';
  const attack = { kind: 'WORLD_EVENT_KIND_ATTACK', sector, endsTick: 4_000_000_000 };
  const news = `Enemies attack sector ${sector}!`;
  const newsSeen = async (): Promise<number> => (await state(page)).bannersShown.filter((b) => b.startsWith(news)).length;
  /** Waits until the news is gone, both arrows show and the hints had their turn, and gives the hint showing. */
  const hintInAttack = async (): Promise<string | undefined> => {
    await expect.poll(async () => (await state(page)).edgeArrows).toEqual(expect.arrayContaining([expect.stringMatching(/^Mission /), `Attack ${sector}`]));
    await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
    await aSecond(page);

    return (await state(page)).hint;
  };

  // The attack starts before the mission's news is gone, so before the hint.
  send({ eventStarted: { event: attack } });
  await expect.poll(newsSeen, { timeout: 30_000 }).toBe(1);
  expect(await hintInAttack(), 'the red arrow comes first').toBeUndefined();
  expect((await state(page)).hintsShown).toEqual([]);

  send({ eventEnded: { event: attack, won: true } });
  await showsHint(page, words('arrow'), 'the hint comes after the attack');

  send({ eventStarted: { event: attack } });
  await expect.poll(newsSeen, { timeout: 30_000 }).toBe(2);
  expect((await state(page)).hint, 'the news replaces the hint').toBeUndefined();
  expect(await hintInAttack(), 'and it does not come back during the attack').toBeUndefined();
});

test('the rescue hint leaves out the guards once they are gone, stays next to the ship, and goes as it is saved (#606, decision 34)', async ({ page }) => {
  test.setTimeout(90_000);
  const ship = { derelictId: 4_000_000_000, x: 60, y: 0, angle: 0, rescue: 0, goneTick: 4_000_000_000, held: true };
  let there = true;
  const send = await play(page, ['rescue'], (message) => {
    if (message.snapshot !== undefined) {
      message.snapshot.derelicts = there ? [ship] : [];
    }
  });
  // Within reach from the start: that used to do the hint before it showed.
  const { x, y } = (await state(page)).ship;
  Object.assign(ship, { x: x + 60, y });
  await showsHint(page, words('rescue'), 'the guards come first');
  ship.held = false;
  await showsHint(page, words('rescue', true), 'no guards left');
  await aSecond(page);
  expect((await state(page)).hint, 'it stays while the ship is next to it').toBe(words('rescue', true));
  send({ derelictRescued: { derelictId: ship.derelictId, playerId: (await state(page)).net.playerId, tick: 1 } });
  there = false;
  await showsHint(page, undefined, 'saved');
  there = true;
  await aSecond(page);
  expect((await state(page)).hint, 'seen, so the next ship brings none').toBeUndefined();
});

test('the revive hint stays next to a downed friend until they are back, and the respawn hint waits for a squadmate (#606, decision 34)', async ({ page }) => {
  test.setTimeout(120_000);
  const mate = { playerId: 'mate', name: 'Mira', color: 0xffffff, squadron: '', loadout: {} };
  const seat = { seat: 16, info: mate, x: 0, y: 0, damage: 0 };
  let online = false;
  const send = await play(page, ['revive', 'respawn'], (message) => {
    if (message.snapshot !== undefined && online) {
      message.snapshot.seats = [...(message.snapshot.seats ?? []), seat];
    }
  });
  await expect.poll(async () => (await state(page)).squadron).not.toBe('');
  const s = await state(page);
  Object.assign(seat, { x: Math.round((s.ship.x + 60) * WIRE_UNITS_PER_PIXEL), y: Math.round(s.ship.y * WIRE_UNITS_PER_PIXEL) });
  send({ respawnCharges: { charges: 1 } });
  await expect.poll(async () => (await state(page)).respawnCharges).toBe(1);
  await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
  await aSecond(page);
  expect((await state(page)).hint, 'a charge, but nobody to respawn next to').toBeUndefined();
  online = true;
  await expect.poll(async () => (await state(page)).net.others.length).toBe(1);
  await aSecond(page);
  expect((await state(page)).hint, 'a friend in another squadron does not count').toBeUndefined();
  mate.squadron = s.squadron;
  await showsHint(page, words('respawn'), 'a squadmate is online');

  // The respawn hint shows for its 20 s, and the next comes 20 s after it.
  seat.damage = MAX_DAMAGE;
  await expect.poll(async () => (await state(page)).hint, { message: 'the friend went down next to the ship', timeout: 60_000 }).toBe(words('revive'));
  await aSecond(page);
  expect((await state(page)).hint, 'it stays while the ship is next to them').toBe(words('revive'));
  seat.damage = MAX_DAMAGE - 1;
  await showsHint(page, undefined, 'the friend is back');
});

test('a ship saved and a friend brought back next to the player use up their hints, even behind the map (#606, decision 34)', async ({ page }) => {
  // A boot, waiting for the GPU to build the shaders (#471): up to 25 s on a busy machine (#627).
  test.setTimeout(90_000);
  const ship = { derelictId: 4_000_000_000, x: 0, y: 0, angle: 0, rescue: 0, goneTick: 4_000_000_000, held: false };
  const seat = { seat: 16, info: { playerId: 'mate', name: 'Mira', color: 0xffffff, squadron: '', loadout: {} }, x: 0, y: 0, damage: MAX_DAMAGE };
  let there = false;
  const send = await play(page, ['rescue', 'revive'], (message) => {
    if (message.snapshot !== undefined && there) {
      message.snapshot.derelicts = [ship];
      message.snapshot.seats = [...(message.snapshot.seats ?? []), seat];
    }
  });
  /** The two hints the page has saved as seen. A hint that only ends is not saved while it waits; one that is done is. */
  const seen = (): Promise<string[]> =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('voidmarch.hints') ?? '{}') as { seen?: string[] };

      return (saved.seen ?? []).filter((id) => id === 'rescue' || id === 'revive').sort();
    });
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  const s = await state(page);
  Object.assign(ship, { x: s.ship.x + 60, y: s.ship.y });
  Object.assign(seat, { x: Math.round((s.ship.x - 60) * WIRE_UNITS_PER_PIXEL), y: Math.round(s.ship.y * WIRE_UNITS_PER_PIXEL) });
  there = true;
  await expect.poll(async () => (await state(page)).net.others.length).toBe(1);
  await aSecond(page);
  expect(await seen(), 'both hints wait behind the map').toEqual([]);
  send({ derelictRescued: { derelictId: ship.derelictId, playerId: s.net.playerId, tick: 1 } });
  await expect.poll(seen).toEqual(['rescue']);
  seat.damage = MAX_DAMAGE - 1;
  await expect.poll(seen).toEqual(['rescue', 'revive']);
});

/** A squadmate who is up, put in every snapshot; they join the player's squadron once that is known. */
function squadmate(): { seat: object; join: (page: Page) => Promise<void> } {
  const info = { playerId: 'mate', name: 'Mira', color: 0xffffff, squadron: '', loadout: {} };

  return {
    seat: { seat: 16, info, x: 0, y: 0, damage: 0 },
    join: async (page) => {
      await expect.poll(async () => (await state(page)).squadron).not.toBe('');
      info.squadron = (await state(page)).squadron;
    },
  };
}

test('the respawn hint comes right after the save that earned it, without the 20 s between two hints (#606, decision 35)', async ({ page }) => {
  test.setTimeout(90_000);
  const ship = { derelictId: 4_000_000_000, x: 0, y: 0, angle: 0, rescue: 0, goneTick: 4_000_000_000, held: false };
  const mate = squadmate();
  let there = false;
  const send = await play(page, ['rescue', 'respawn'], (message) => {
    if (message.snapshot !== undefined) {
      message.snapshot.seats = [...(message.snapshot.seats ?? []), mate.seat];
      message.snapshot.derelicts = there ? [ship] : [];
    }
  });
  await mate.join(page);
  const s = await state(page);
  Object.assign(ship, { x: s.ship.x + 60, y: s.ship.y });
  there = true;
  await showsHint(page, words('rescue', true), 'what saving it gives');
  send({ respawnCharges: { charges: 1 } });
  send({ derelictRescued: { derelictId: ship.derelictId, playerId: s.net.playerId, tick: 1 } });
  there = false;
  await expect.poll(async () => (await state(page)).hint, { message: 'sooner than the 20 s between two hints', timeout: HINT_GAP_MS - 5_000 }).toBe(words('respawn'));
});

test('a respawn from an earlier visit lets the gold arrow hint go first (#606, decision 35)', async ({ page }) => {
  test.setTimeout(90_000);
  const mate = squadmate();
  await play(page, ['arrow', 'respawn'], (message) => {
    if (message.welcome !== undefined) {
      Object.assign(message.welcome, { respawnCharges: 1 });
    }
    if (message.snapshot !== undefined) {
      message.snapshot.seats = [...(message.snapshot.seats ?? []), mate.seat];
    }
  });
  await mate.join(page);
  await showsHint(page, words('arrow'), 'where to fly comes first');
  expect((await state(page)).hintsShown).toEqual(['arrow']);
});

test('a returning player with two weapons gets the gold arrow hint first, also when the mission comes late (#606, decision 36)', async ({ page }) => {
  test.setTimeout(90_000);
  await play(
    page,
    ['arrow', 'parts'],
    (message) => {
      message.welcome?.unlocks?.push({ part: { weapon: 'WEAPON_ROCKETS' } });
    },
    2_000,
  );
  await expect.poll(async () => Object.keys((await state(page)).unlocks)).toContain('rockets');
  await showsHint(page, words('arrow'), 'where to fly comes first');
  expect((await state(page)).hintsShown, 'nothing showed before the news of the mission').toEqual(['arrow']);
});

for (const { name, kept } of [
  { name: 'free', kept: false },
  { name: 'kept in the window', kept: true },
]) {
  test(`the hint about the strengths of the parts comes after the callout, and opening a list ends it, with the mouse ${name} (#606, decision 36)`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript((pointerLock) => {
      localStorage.setItem('voidmarch.display', JSON.stringify({ pointerLock }));
    }, kept);
    const send = await play(page, ['newWeapon', 'parts']);
    const unlocks = (await state(page)).unlocks;
    expect(Object.keys(unlocks), 'one part of each kind, so nothing to choose').toHaveLength(3);
    await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
    await aSecond(page);
    expect((await state(page)).hint).toBeUndefined();

    const playerId = (await state(page)).net.playerId;
    send({ pickupTaken: { id: 4_000_000_000, playerId, gains: [{ playerId, unlock: { part: { weapon: 'WEAPON_ROCKETS' } } }] } });
    await expect.poll(async () => (await state(page)).hint, { message: 'the callout first' }).toMatch(/^New weapon: Rockets/);
    // A list opened now ends the callout only.
    await page.keyboard.press('1');
    await showsHint(page, undefined, 'the callout is done');
    await expect(page.locator('#hud-gauge .hud-drop')).toHaveCount(0);
    await expect
      .poll(async () => (await state(page)).hint, { message: '20 s after the callout', timeout: 60_000 })
      .toBe(hintPlain(hintText('parts', kept ? 'mouseKept' : 'mouseFree')));
    await expect(page.locator('#hud-hints .hud-hint:not([hidden]) .line:not([hidden])')).toHaveText((await state(page)).hint ?? '');

    await page.keyboard.press('2');
    await showsHint(page, undefined, 'a list is open');
    await expect(page.locator('#hud-gauge .hud-drop')).toHaveCount(0);
    await aSecond(page);
    expect((await state(page)).hintsShown, 'it does not come back').toEqual(['newWeapon', 'parts']);
    expect((await state(page)).hint).toBeUndefined();
  });
}

test('the force field hint names the 4 sectors while the Dreadnought sleeps, and the map once it is awake (#606, decisions 33 and 34)', async ({ page }) => {
  test.setTimeout(90_000);
  // Just inside E3, before the field of F3 beyond it, up and right from home.
  const out = { x: Math.cos(-Math.PI / 6), y: Math.sin(-Math.PI / 6) };
  const asleep = { openRings: 1, opened: [] };
  const send = await play(page, ['forceField'], (message) => {
    if (message.welcome !== undefined) {
      Object.assign(message.welcome, { spawnX: out.x * 2480, spawnY: out.y * 2480, frontier: asleep });
    }
    if (message.frontier !== undefined) {
      message.frontier = asleep;
    }
    if (message.snapshot !== undefined) {
      // E3's enemies could take the ship down, which hides the hint (#681).
      message.snapshot.enemyStatuses = [];
    }
  });
  const s = await state(page);
  await aimAt(page, s, s.ship.x + out.x * 150, s.ship.y + out.y * 150);
  await page.keyboard.down('w');
  await showsHint(page, words('forceField'), 'the field zaps the ship');
  // Another sector of ring 2, so the field ahead stays.
  send({ frontier: { openRings: 1, opened: ['B4'] } });
  await showsHint(page, words('forceField', true), 'the Dreadnought woke');
  await page.keyboard.up('w');
});
