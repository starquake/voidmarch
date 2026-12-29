import { expect, fresh as test } from './fixtures.ts';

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
