import { expect, test } from './fixtures.ts';
import { state, thrustSeen, ticksPass } from './hunt.ts';
import { changeOption, pickOption } from './settings.ts';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
});

test('F2 opens the settings, the ship holds still, and changes apply and are remembered', async ({ page }) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): often 13 to 19 s each on a busy machine.
  test.setTimeout(60_000);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  // The same words as the intro screen's (#606).
  await expect(page.locator('#settings-form .loadout-keys')).toContainText('Esc closes it · ↑↓ choose');
  await expect(page.locator('#settings-form .loadout-keys'), 'with the same capitals (decision 29)').toContainText('· The game goes on behind it');
  // The specs' pages fly ship-relative (fixtures.ts).
  await expect(page.locator('#settings-rows .settings-row')).toHaveText([
    'Sound100%',
    'Music100%',
    'Controlsship-relative',
    'Rotationfree',
    'Effectson',
    'Frame ratethe display\'s own',
    // Auto lowers it only above 1080p (#601).
    'Resolutionauto (full)',
    'Pixel-perfecton',
    // The specs keep the mouse free and the hints off (fixtures.ts).
    'Mousefree',
    'Hintsoff',
    'Boss tauntson',
  ]);

  await page.keyboard.down('w');
  expect(await thrustSeen(page, 400), 'the ship holds still under the screen').toBe(false);
  await page.keyboard.up('w');

  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).effects).toBe(false);
  await expect(page.locator('#settings-rows .settings-row.selected')).toHaveText('Effectsoff');
  await page.locator('#settings-rows .settings-row', { hasText: 'Rotation' }).click();
  await expect.poll(async () => (await state(page)).rotationSnap).toBe(16);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  await page.keyboard.down('w');
  expect(await thrustSeen(page, 400), 'W flies once it closes').toBe(true);
  await page.keyboard.up('w');

  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await expect.poll(async () => (await state(page)).effects).toBe(false);
  expect((await state(page)).rotationSnap).toBe(16);
});

test('Sound and Music step through their volumes, each alone, and are remembered (#437)', async ({ page }) => {
  // Fifty-odd steps and a reload: longer than one flight, on CI's software WebGL.
  test.setTimeout(90_000);
  const row = (label: string) => page.locator('#settings-rows .settings-row', { hasText: label });
  const audio = async () => (await state(page)).audio;
  await page.locator('#game canvas').click();
  await expect.poll(async () => (await audio()).playingMusic, { message: 'music starts' }).toMatch(/^music-/);
  await expect.poll(async () => (await audio()).musicVolume).toBeCloseTo(0.3);
  await expect.poll(async () => (await audio()).engineVolume, { message: 'the engine hums' }).toBeGreaterThan(0);

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await page.keyboard.press('ArrowDown');
  for (let percent = 95; percent > 0; percent -= 5) {
    await page.keyboard.press('Enter');
    await expect(row('Music')).toHaveText(`Music${String(percent)}%`);
    if (percent === 95 || percent === 5) {
      await expect.poll(async () => (await audio()).musicVolume, { message: `music at ${String(percent)}%` }).toBeCloseTo((0.3 * percent) / 100);
    }
  }
  await page.keyboard.press('Enter');
  await expect(row('Music')).toHaveText('Musicoff');
  await expect.poll(async () => (await audio()).playingMusic, { message: 'off stops the music' }).toBeNull();
  expect((await audio()).engineVolume, 'Music leaves the sound alone').toBeGreaterThan(0);
  await page.keyboard.press('Space');
  await expect(row('Music')).toHaveText('Music100%');
  await expect.poll(async () => (await audio()).musicVolume, { message: 'the music comes back' }).toBeCloseTo(0.3);

  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#settings-rows .settings-row.selected')).toHaveText('Sound100%');
  await page.keyboard.press('ArrowRight');
  await expect(row('Sound')).toHaveText('Sound100%');
  for (let percent = 95; percent >= -5; percent -= 5) {
    await page.keyboard.press('ArrowLeft');
    await expect(row('Sound')).toHaveText(percent > 0 ? `Sound${String(percent)}%` : 'Soundoff');
  }
  await expect.poll(async () => (await audio()).engineVolume, { message: 'Sound off silences the engine' }).toBe(0);
  expect((await audio()).playingMusic, 'Sound leaves the music alone').toMatch(/^music-/);
  expect((await audio()).musicVolume).toBeCloseTo(0.3);
  for (let percent = 5; percent <= 50; percent += 5) {
    await page.keyboard.press('ArrowRight');
    await expect(row('Sound')).toHaveText(`Sound${String(percent)}%`);
  }
  await expect.poll(async () => (await audio()).engineVolume, { message: 'the engine comes back' }).toBeGreaterThan(0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowLeft');
  await expect(row('Music')).toHaveText('Music95%');

  const fire = async (): Promise<void> => {
    const shots = (await state(page)).shotsFired;
    const box = await page.locator('#game canvas').boundingBox();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2 + 100, (box?.y ?? 0) + (box?.height ?? 0) / 2);
    await page.mouse.down();
    await expect.poll(async () => (await state(page)).shotsFired, { message: 'the ship fires' }).toBeGreaterThan(shots);
    await page.mouse.up();
  };
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  const heard = (await audio()).effectsPlayed;
  await fire();
  await expect.poll(async () => (await audio()).effectsPlayed, { message: 'the shots are heard' }).toBeGreaterThan(heard);
  // Your own shot plays at 0.35 at 100%.
  await expect.poll(async () => (await audio()).lastShotVolume, { message: 'the shot at half volume' }).toBeCloseTo(0.35 / 2);

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('ArrowLeft');
  }
  await expect(row('Sound')).toHaveText('Soundoff');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  const silent = (await audio()).effectsPlayed;
  await fire();
  await ticksPass(page, 10);
  expect((await audio()).effectsPlayed, 'Sound off plays no one-shot sound').toBe(silent);

  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  expect(await audio()).toMatchObject({ sound: 0, music: 95 });
  await page.keyboard.press('F2');
  await expect(page.locator('#settings-rows .settings-row').first()).toHaveText('Soundoff');
  await expect(row('Music')).toHaveText('Music95%');
});

test('the old option keys switch nothing', async ({ page }) => {
  const before = await state(page);
  // M last: online, it opens the full map, which would take the keys after it.
  for (const key of ['n', 'c', 'r', 'f', 'v', 'p', 'm']) {
    await page.keyboard.press(key);
  }
  await ticksPass(page, 2);
  expect(await state(page)).toMatchObject({
    audio: { sound: 100, music: 100 },
    controlMode: before.controlMode,
    rotationSnap: 0,
    effects: true,
    fpsCap: false,
    cssPixels: false,
  });
});

test('?effects=0 turns the effects off for this visit, and the Effects row says so', async ({ page }) => {
  // Three page loads, with the one before each test.
  test.setTimeout(60_000);
  await page.goto('/?effects=0');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  expect((await state(page)).effects).toBe(false);
  await page.keyboard.press('F2');
  await expect(page.locator('#settings-rows .settings-row', { hasText: 'Effects' })).toHaveText('Effectsoff');
  await page.keyboard.press('Escape');

  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  expect((await state(page)).effects, 'the effects picked before').toBe(true);
});

test.describe('with the game\'s own default effects', () => {
  test.use({ effects: 'game' });

  test('effects start off on a software renderer and on with a GPU, until the player picks them (#234)', async ({ page }) => {
    // Three boots, each waiting for the GPU to build the shaders (#471): often 13 to 19 s each on a busy machine.
    test.setTimeout(90_000);
    const { effects, softwareRenderer } = await state(page);
    expect(effects).toBe(!softwareRenderer);

    await changeOption(page, 'Rotation');
    await page.reload();
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    expect((await state(page)).effects, 'saving the rotation leaves the default to the renderer').toBe(!softwareRenderer);

    await pickOption(page, 'Effects', softwareRenderer ? 'on' : 'off');
    await expect.poll(async () => (await state(page)).effects).toBe(softwareRenderer);
    await page.reload();
    await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
    expect((await state(page)).effects, 'the picked effects win over the default').toBe(softwareRenderer);
  });
});

test('the Mouse row changes and is remembered', async ({ page }) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): often 13 to 19 s each on a busy machine.
  test.setTimeout(60_000);
  const mouseRow = page.locator('#settings-rows .settings-row', { hasText: 'Mouse' });
  await changeOption(page, 'Mouse');
  await page.reload();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await expect(mouseRow).toHaveText('Mousekept in the window');
  await mouseRow.click();
  await expect(mouseRow).toHaveText('Mousefree');
});

test('F2 opens and closes the settings, and Esc with nothing open opens nothing (#408)', async ({ page }) => {
  await page.keyboard.press('Escape');
  await ticksPass(page, 2);
  expect((await state(page)).settingsScreen).toBe(false);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
});
