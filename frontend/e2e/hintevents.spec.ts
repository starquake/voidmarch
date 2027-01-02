import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';
import { HINT_IDS, hintPlain, hintText, type HintId } from '../src/sim/hints.ts';

/**
 * Hints during things the e2e map has none of, or only after a long fight:
 * the page plays over JSON, and the spec puts server messages of its own
 * between the real ones.
 */

/** Plays over JSON with only the hints in left to show, and gives a way to send the page a server message. */
async function play(page: Page, left: readonly HintId[]): Promise<(message: object) => void> {
  let toPage: ((message: string) => void) | undefined;
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    toPage = (message) => {
      ws.send(message);
    };
    server.onMessage((message) => {
      ws.send(message);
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

test('no hint sends the player to the gold arrow while an attack runs, and the news of an attack replaces it (#606, decision 32)', async ({ page }) => {
  // Four pieces of news at 6 s each, and a boot.
  test.setTimeout(120_000);
  const send = await play(page, ['arrow']);
  await expect.poll(async () => (await state(page)).mission).toMatch(/^[A-G]\d$/);
  const sector = (await state(page)).mission === 'C3' ? 'E3' : 'C3';
  const attack = { kind: 'WORLD_EVENT_KIND_ATTACK', sector, endsTick: 4_000_000_000 };
  const arrow = hintPlain(hintText('arrow', 'mouseFree'));
  const news = `Enemies attack sector ${sector}!`;
  const newsSeen = async (): Promise<number> => (await state(page)).bannersShown.filter((b) => b.startsWith(news)).length;
  /** Waits until the news is gone, both arrows show and the hints had their turn, and gives the hint showing. */
  const hintInAttack = async (): Promise<string | undefined> => {
    await expect.poll(async () => (await state(page)).edgeArrows).toEqual(expect.arrayContaining([expect.stringMatching(/^Mission /), `Attack ${sector}`]));
    await expect.poll(async () => (await state(page)).missionBanner, { timeout: 30_000 }).toBeUndefined();
    await page.waitForFunction((from) => (window.voidmarch?.simTicks ?? 0) > from + 60, (await state(page)).simTicks);

    return (await state(page)).hint;
  };

  // The attack starts before the mission's news is gone, so before the hint.
  send({ eventStarted: { event: attack } });
  await expect.poll(newsSeen, { timeout: 30_000 }).toBe(1);
  expect(await hintInAttack(), 'the red arrow comes first').toBeUndefined();
  expect((await state(page)).hintsShown).toEqual([]);

  send({ eventEnded: { event: attack, won: true } });
  await expect.poll(async () => (await state(page)).hint, { message: 'the hint comes after the attack', timeout: 30_000 }).toBe(arrow);

  send({ eventStarted: { event: attack } });
  await expect.poll(newsSeen, { timeout: 30_000 }).toBe(2);
  expect((await state(page)).hint, 'the news replaces the hint').toBeUndefined();
  expect(await hintInAttack(), 'and it does not come back during the attack').toBeUndefined();
});
