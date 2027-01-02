import type { Page } from '@playwright/test';

import { expect, fresh as test } from './fixtures.ts';
import { coveredOnScreen } from './screens.ts';

const UNKNOWN = 'a-key-this-server-never-gave';

test('a key the server does not know is set aside, and an older key it knows joins as that player (#581)', async ({ page, request }) => {
  const response = await request.post('/api/players', { data: { name: 'Returning' } });
  const old = (await response.json()) as { id: string; token: string };
  // Seeded once: the page reloads itself after the server refuses the key.
  await page.addInitScript(
    ([unknown, token]) => {
      if (sessionStorage.getItem('seeded') === null) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('voidmarch.token', unknown);
        localStorage.setItem('voidmarch.oldTokens', JSON.stringify([token]));
        localStorage.setItem('voidmarch.introSeen', '1');
      }
    },
    [UNKNOWN, old.token] as const,
  );

  await page.goto('/');
  await expect
    .poll(() => page.evaluate(() => (window.voidmarch?.net.status === 'online' ? window.voidmarch.net.playerId : undefined)).catch(() => undefined), {
      message: 'the page plays online as the old player',
      timeout: 30_000,
    })
    .toBe(old.id);
  await expect(page.locator('#name-form')).toBeHidden();

  const saved = await page.evaluate(() => ({
    token: localStorage.getItem('voidmarch.token'),
    old: JSON.parse(localStorage.getItem('voidmarch.oldTokens') ?? '[]') as unknown,
  }));
  expect(saved).toEqual({ token: old.token, old: [UNKNOWN] });
});

const KNOWN = '**/api/players/known';

/** Seeds a browser whose keys are all set aside, before the page loads. */
async function setAside(page: Page, tokens: string[]): Promise<void> {
  await page.addInitScript((old) => {
    if (sessionStorage.getItem('seeded') === null) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('voidmarch.oldTokens', JSON.stringify(old));
      localStorage.setItem('voidmarch.introSeen', '1');
    }
  }, tokens);
}

test('a server that does not answer about an old key is asked again, and the old account comes back (#667)', async ({ page, request }) => {
  // The pauses between the questions, then a boot, which waits for the GPU to build the shaders (#471).
  test.setTimeout(60_000);
  const response = await request.post('/api/players', { data: { name: 'Patient' } });
  const old = (await response.json()) as { id: string; token: string };
  await setAside(page, [UNKNOWN, old.token]);
  let server: 'unreachable' | 'over its limit' | 'up' = 'unreachable';
  await page.route(KNOWN, (route) => {
    switch (server) {
      case 'unreachable':
        return route.abort();
      case 'over its limit':
        return route.fulfill({ status: 429, json: { error: 'too many questions' } });
      case 'up':
        return route.continue();
    }
  });

  await page.goto('/');
  const message = page.locator('#unanswered');
  await expect(message).toBeVisible();
  await expect(message).toContainText("Can't reach the server. Trying again…");
  await expect(page.locator('#name-form'), 'no answer is not "not known"').toBeHidden();
  expect(await coveredOnScreen(page)).toEqual([]);

  // A refusal over the limit is no answer either.
  const refused = page.waitForResponse(KNOWN);
  server = 'over its limit';
  expect((await refused).status()).toBe(429);
  await expect(message).toBeVisible();
  await expect(page.locator('#name-form')).toBeHidden();

  server = 'up';
  await expect(message).toBeHidden({ timeout: 30_000 });
  // The game's boot keeps the page busy (#471), so only the test's time bounds it.
  await page.waitForFunction((id) => window.voidmarch?.net.status === 'online' && window.voidmarch.net.playerId === id, old.id);
  await expect(page.locator('#name-form')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('voidmarch.token'))).toBe(old.token);
});

test('the name screen shows once the server answers that it knows no old key (#667)', async ({ page }) => {
  await setAside(page, [UNKNOWN]);
  await page.route(KNOWN, (route) => route.fulfill({ status: 500, json: { error: 'no database' } }));
  await page.goto('/');
  const message = page.locator('#unanswered');
  await expect(message).toBeVisible();
  await expect(page.locator('#name-form')).toBeHidden();

  await page.unroute(KNOWN);
  await expect(page.locator('#name-form')).toBeVisible({ timeout: 30_000 });
  await expect(message).toBeHidden();
});

test('a player can play alone while the server does not answer, and keeps the old key (#667)', async ({ page }) => {
  await setAside(page, [UNKNOWN]);
  let asked = 0;
  await page.route(KNOWN, (route) => {
    asked++;

    return route.abort();
  });
  await page.goto('/');
  await page.locator('#unanswered-alone').click();
  const before = asked;
  await expect(page.locator('#unanswered')).toBeHidden();
  await expect(page.locator('#loading-strip')).toBeVisible();
  await expect(page.locator('#name-form')).toBeHidden();
  await page.waitForFunction(() => window.voidmarch?.ready === true);
  expect(asked, 'the questions have stopped').toBe(before);
  expect(await page.evaluate(() => localStorage.getItem('voidmarch.oldTokens'))).toBe(JSON.stringify([UNKNOWN]));
});
