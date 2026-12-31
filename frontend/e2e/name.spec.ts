import { expect, fresh as test } from './fixtures.ts';

test('the first visit asks for a name, then plays online', async ({ page }) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): often 13 to 19 s each on a busy machine.
  test.setTimeout(60_000);
  await page.goto('/');
  const form = page.locator('#name-form');
  await expect(form).toBeVisible();

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Pick a name first.');

  await page.getByLabel('Pick a name').fill('Mo!');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('letters, digits');

  await page.getByLabel('Pick a name').fill('Joost');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // The game boots behind the form and keeps the page busy (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(form).toBeHidden({ timeout: 0 });
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');

  // The token is kept: a reload goes straight into the game.
  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect(form).toBeHidden();
});

test('typing a name does not steer the game', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Pick a name').pressSequentially('Wasd Mcnfr');
  await expect(page.getByLabel('Pick a name')).toHaveValue('Wasd Mcnfr');
});

test('a token the server forgot asks for a name again', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded') === null) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('voidmarch.token', 'forgotten');
    }
  });
  await page.goto('/');
  await expect(page.locator('#name-form')).toBeVisible();
});
